"""
Step 6D regression tests for Administrator Audit Logs, CSV Formula-Injection Protection,
Read-Only Enforcement, Privacy Redaction, and System Health/Readiness Diagnostics.
Uses isolated temporary SQLite databases and temporary vector stores.
"""

import csv
import io
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

import app.api.health as health_api
from app.core.config import get_settings
from app.db.audit_repo import AuditLogRepository, neutralize_csv_cell
from app.db.database import CURRENT_SCHEMA_VERSION, DatabaseManager
from app.rag.document_loader import Document
from app.rag.embeddings import FastLocalEmbedding
from app.rag.vector_store import TheGrandoraVectorStore
from app.main import app


_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()
_TEST_KID = "step6d-ec-kid"
_ISSUER = "https://step6d-test.supabase.co/auth/v1"


def _mint_jwt(sub: str, email: str, role: str = "guest") -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": _ISSUER,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=30)).timestamp()),
        "app_metadata": {"role": role, "email_verified": True},
    }
    return jwt.encode(payload, _PRIVATE_KEY, algorithm="ES256", headers={"kid": _TEST_KID})


@pytest.fixture()
def isolated_step6d_env(tmp_path: Path, monkeypatch):
    db_mgr = DatabaseManager(db_path=tmp_path / "isolated_step6d.db")
    audit_repo = AuditLogRepository(db=db_mgr)
    vec_store = TheGrandoraVectorStore(
        embedding_model=FastLocalEmbedding(),
        storage_dir=tmp_path / "vec6d",
    )
    vec_store.replace_all(
        [
            Document(
                page_content="The Grandora Hotel provides 24-hour Front Desk support.",
                metadata={"source": "hotel.txt", "chunk_id": "c1"},
            )
        ]
    )

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step6d-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)

    # Seed 25 audit rows spanning multiple action types and dates
    for idx in range(25):
        day = 1 + (idx % 5)
        evt = "KB_REINDEXED" if idx % 3 == 0 else ("KB_REINDEX_FAILED" if idx % 5 == 0 else "INQUIRY_UPDATED")
        audit_repo.record(
            event_type=evt,
            actor_id=f"admin-actor-{idx % 2}",
            actor_role="admin",
            target_type="inquiry" if evt == "INQUIRY_UPDATED" else "vector_store",
            target_id=f"GRD-6D{idx:03d}" if evt == "INQUIRY_UPDATED" else "grandora_index",
            details={
                "step": idx,
                "secret_token": "should-never-appear-raw",
                "password": "secret-password",
                "raw_jwt": "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature12345",
                "file_path": "D:\\Users\\secret\\private.db",
            },
        )
        # Adjust created_at deterministically for date filter testing
        with db_mgr.connection(write=True) as conn:
            conn.execute(
                "UPDATE audit_logs SET created_at = ? WHERE id = (SELECT MAX(id) FROM audit_logs)",
                (f"2026-12-{day:02d}T12:00:00+00:00",),
            )

    old_store = health_api._vector_store
    health_api.set_health_vector_store(vec_store)

    with (
        patch("app.api.audit.get_audit_repository", return_value=audit_repo),
        patch("app.api.health.get_database_manager", return_value=db_mgr),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        yield TestClient(app), audit_repo, db_mgr, vec_store

    health_api.set_health_vector_store(old_store)


def test_audit_logs_rbac_readonly_and_privacy_redaction(isolated_step6d_env):
    client, _repo, _db, _vec = isolated_step6d_env
    guest_headers = {"Authorization": f"Bearer {_mint_jwt('guest-6d', 'guest@grandora.test', role='guest')}"}
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-6d', 'admin@grandora.test', role='admin')}"}

    # Unauthenticated -> 401; Guest -> 403 on both logs & CSV export
    for ep in ("/api/audit/logs", "/api/audit/logs/export"):
        assert client.get(ep).status_code == 401
        assert client.get(ep, headers=guest_headers).status_code == 403

    # Audit logs cannot be modified or deleted through API (405 Method Not Allowed)
    assert client.post("/api/audit/logs", headers=admin_headers, json={}).status_code == 405
    assert client.delete("/api/audit/logs", headers=admin_headers).status_code == 405

    # Paginated admin fetch
    res = client.get("/api/audit/logs?limit=10&offset=0", headers=admin_headers)
    assert res.status_code == 200
    assert res.headers.get("X-Total-Count") == "25"
    body = res.json()
    assert body["total"] == 25
    assert len(body["items"]) == 10
    assert "KB_REINDEXED" in body["actionTypes"]

    first = body["items"][0]
    for required_key in ("id", "eventType", "outcome", "actorId", "actorRole", "details", "createdAt"):
        assert required_key in first

    # Privacy redaction check across serialized response
    serialized = str(body)
    assert "should-never-appear-raw" not in serialized
    assert "secret-password" not in serialized
    assert "signature12345" not in serialized
    assert "D:\\Users\\secret" not in serialized
    assert first["details"]["secret_token"] == "[REDACTED]"
    assert first["details"]["password"] == "[REDACTED]"


def test_audit_logs_filters_pagination_and_422_validation(isolated_step6d_env):
    client, _repo, _db, _vec = isolated_step6d_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-6d', 'admin@grandora.test', role='admin')}"}

    # Action filter + date filter + search
    filtered = client.get(
        "/api/audit/logs?actionType=INQUIRY_UPDATED&dateFrom=2026-12-01&dateTo=2026-12-03&search=GRD-6D",
        headers=admin_headers,
    )
    assert filtered.status_code == 200
    f_json = filtered.json()
    assert f_json["total"] > 0
    assert all(item["eventType"] == "INQUIRY_UPDATED" for item in f_json["items"])
    assert all("2026-12-01" <= item["createdAt"][:10] <= "2026-12-03" for item in f_json["items"])

    # Invalid date format and inverted range rejected cleanly with 422
    assert client.get("/api/audit/logs?dateFrom=12-01-2026", headers=admin_headers).status_code == 422
    assert (
        client.get("/api/audit/logs/export?dateFrom=2026-12-10&dateTo=2026-12-02", headers=admin_headers).status_code
        == 422
    )


def test_audit_csv_export_neutralizes_formula_injection_and_redacts_secrets(isolated_step6d_env):
    client, audit_repo, _db, _vec = isolated_step6d_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-6d', 'admin@grandora.test', role='admin')}"}

    # Inject dangerous spreadsheet formulas into target_id and actor_id
    audit_repo.record(
        event_type="INQUIRY_UPDATED",
        actor_id="=CMD|'/C calc'!A0",
        actor_role="+admin",
        target_type="inquiry",
        target_id="@SUM(1,2)",
        details={"note": " =HYPERLINK(\"http://evil.test\",\"click\")"},
    )

    assert neutralize_csv_cell("-2+3") == "'-2+3"
    assert neutralize_csv_cell("\t=1+1") == "'\t=1+1"
    assert neutralize_csv_cell("GRD-SAFE-100") == "GRD-SAFE-100"

    export_res = client.get("/api/audit/logs/export?actionType=INQUIRY_UPDATED", headers=admin_headers)
    assert export_res.status_code == 200
    assert "text/csv" in export_res.headers.get("content-type", "")
    assert 'filename="grandora-audit-logs.csv"' in export_res.headers.get("content-disposition", "")

    csv_text = export_res.text
    assert "should-never-appear-raw" not in csv_text
    assert "secret-password" not in csv_text

    reader = list(csv.reader(io.StringIO(csv_text)))
    header = reader[0]
    assert header == ["id", "eventType", "outcome", "actorId", "actorRole", "targetType", "targetId", "details", "createdAt"]
    newest = reader[1]
    assert newest[3].startswith("'")  # '=CMD...
    assert newest[4].startswith("'")  # '+admin
    assert newest[6].startswith("'")  # '@SUM(1,2)


def test_system_health_and_readiness_reflect_real_dependencies(isolated_step6d_env):
    client, _repo, _db, vec_store = isolated_step6d_env

    ready = client.get("/api/ready")
    assert ready.status_code == 200
    r_json = ready.json()
    assert r_json["ready"] is True
    assert r_json["database_connected"] is True
    assert r_json["schema_version"] == CURRENT_SCHEMA_VERSION
    assert r_json["vector_store_loaded"] is True

    # Clearing vector store causes truthful HTTP 503 readiness failure
    vec_store.clear()
    unready = client.get("/api/ready")
    assert unready.status_code == 503
    assert unready.json()["detail"]["vector_store_loaded"] is False
