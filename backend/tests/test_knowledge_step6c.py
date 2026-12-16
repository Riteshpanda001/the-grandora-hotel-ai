"""
Step 6C regression tests for Knowledge Base Management, Safe Reindexing & RAG Diagnostics:
- Admin-only RBAC enforcement on GET /api/health/knowledge, POST /reindex, POST /test-retrieval
- Accurate knowledge statistics, sanitized document metadata, and no OS path / secret leakage
- Successful rebuild updating store_info & recording KB_REINDEXED audit log
- Failed rebuild retaining the previous working index cleanly & recording sanitized last_error
- Concurrent reindex conflict protection (HTTP 409 Conflict)
- Retrieval diagnostic query execution & HTTP 422 validation
Uses isolated temporary documents directory, vector store, and SQLite audit DB.
"""

import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

import app.api.health as health_api
from app.core.config import get_settings
from app.db.audit_repo import AuditLogRepository
from app.db.database import DatabaseManager
from app.rag.embeddings import FastLocalEmbedding
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService
from app.main import app


_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()
_TEST_KID = "step6c-ec-kid"
_ISSUER = "https://step6c-test.supabase.co/auth/v1"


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
def isolated_kb_env(tmp_path: Path, monkeypatch):
    docs_dir = tmp_path / "isolated_docs"
    docs_dir.mkdir(parents=True, exist_ok=True)
    doc_file = docs_dir / "grandora_sample_policy.txt"
    doc_file.write_text(
        "The Grandora Hotel check-in time is 2:00 PM and check-out time is 11:00 AM. "
        "Deluxe Rooms include complimentary high-speed Wi-Fi and breakfast.",
        encoding="utf-8",
    )

    vec_dir = tmp_path / "isolated_vec"
    db_mgr = DatabaseManager(db_path=tmp_path / "isolated_audit.db")
    audit_repo = AuditLogRepository(db=db_mgr)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step6c-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)
    monkeypatch.setattr(settings, "DOCUMENTS_DIR", "knowledge_base/documents")
    monkeypatch.setattr(type(settings), "RESOLVED_DOCUMENTS_DIR", property(lambda _self: docs_dir))
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "super-secret-gemini-key-do-not-expose")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")

    store = TheGrandoraVectorStore(
        embedding_model=FastLocalEmbedding(),
        storage_dir=vec_dir,
    )
    old_store = health_api._vector_store
    health_api.set_health_vector_store(store)
    with KnowledgeService._state_lock:
        KnowledgeService._last_error = None
        KnowledgeService._is_reindexing = False

    with (
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
        patch("app.services.knowledge_service.get_audit_repository", return_value=audit_repo),
    ):
        # Populate initial isolated index cleanly
        svc = KnowledgeService(store)
        svc.ingest_all_documents()
        yield TestClient(app), docs_dir, store, audit_repo

    health_api.set_health_vector_store(old_store)
    with KnowledgeService._state_lock:
        KnowledgeService._last_error = None
        KnowledgeService._is_reindexing = False


def test_step6c_rbac_and_diagnostics_redaction(isolated_kb_env):
    client, docs_dir, _store, _audit = isolated_kb_env
    guest_headers = {"Authorization": f"Bearer {_mint_jwt('g-6c', 'guest@grandora.test', role='guest')}"}
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('a-6c', 'admin@grandora.test', role='admin')}"}

    # Unauthenticated -> 401; Guest -> 403
    for method, url, body in (
        ("GET", "/api/health/knowledge", None),
        ("POST", "/api/health/knowledge/reindex", None),
        ("POST", "/api/health/knowledge/test-retrieval", {"query": "check-in timings", "top_k": 3}),
    ):
        unauth = client.request(method, url, json=body)
        assert unauth.status_code == 401
        guest_res = client.request(method, url, headers=guest_headers, json=body)
        assert guest_res.status_code == 403

    # Admin GET /api/health/knowledge
    diag = client.get("/api/health/knowledge", headers=admin_headers)
    assert diag.status_code == 200
    payload = diag.json()

    assert payload["knowledge_readiness"] == "ready"
    assert payload["documents_found"] == 1
    assert payload["indexed_documents_count"] == 1
    assert payload["indexed_chunks_count"] >= 1
    assert payload["vector_store"]["active"] is True
    assert payload["indexing"]["last_indexed_at"] is not None
    assert payload["llm"]["connectivity_checked"] is False
    assert payload["documents"][0]["filename"] == "grandora_sample_policy.txt"

    # Privacy/redaction: zero OS paths and zero API key secrets exposed
    serialized = str(payload)
    assert str(docs_dir) not in serialized
    assert "super-secret-gemini-key" not in serialized
    assert "file_path" not in serialized


def test_step6c_successful_reindex_and_retrieval_diagnostic(isolated_kb_env):
    client, docs_dir, _store, audit_repo = isolated_kb_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-6c-uid', 'admin@grandora.test', role='admin')}"}

    # Add a second approved doc to isolated directory and trigger admin reindex
    (docs_dir / "grandora_dining_hours.md").write_text(
        "# Signature Dining\nThe Grandora Dining Pavilion serves dinner from 7:00 PM to 11:00 PM daily.",
        encoding="utf-8",
    )

    reindex_res = client.post("/api/health/knowledge/reindex", headers=admin_headers)
    assert reindex_res.status_code == 200
    body = reindex_res.json()
    assert body["ingest"]["status"] == "success"
    assert body["ingest"]["documents_processed"] == 2
    assert body["diagnostics"]["documents_found"] == 2
    assert body["diagnostics"]["indexed_documents_count"] == 2

    audits = audit_repo.list_recent(limit=5, event_type="KB_REINDEXED")
    assert len(audits) >= 1
    assert audits[0]["actorId"] == "admin-6c-uid"
    assert audits[0]["actorRole"] == "admin"

    # Sample retrieval diagnostic returns sanitized filename, page, score & excerpt
    test_res = client.post(
        "/api/health/knowledge/test-retrieval",
        headers=admin_headers,
        json={"query": "dining pavilion dinner hours", "top_k": 3},
    )
    assert test_res.status_code == 200
    t_json = test_res.json()
    assert t_json["vector_store_active"] is True
    assert t_json["results_count"] >= 1
    assert any(r["document_name"] == "grandora_dining_hours.md" for r in t_json["results"])
    assert str(docs_dir) not in str(t_json)

    # Whitespace-only query fails cleanly with 422
    bad_q = client.post(
        "/api/health/knowledge/test-retrieval",
        headers=admin_headers,
        json={"query": "   ", "top_k": 3},
    )
    assert bad_q.status_code == 422


def test_step6c_failed_rebuild_preserves_existing_index_and_sanitizes_error(isolated_kb_env):
    client, _docs_dir, store, audit_repo = isolated_kb_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-fail-uid', 'admin@grandora.test', role='admin')}"}

    initial_count = store.count()
    assert initial_count >= 1
    assert store.is_ready() is True

    with patch.object(
        store,
        "replace_all",
        side_effect=RuntimeError("Vector write failed near D:\\internal\\secret\\file.npy"),
    ):
        fail_res = client.post("/api/health/knowledge/reindex", headers=admin_headers)
        assert fail_res.status_code == 500
        assert "previous working index was preserved" in fail_res.json()["detail"].lower()

    # Previous working index remains intact and searchable
    assert store.is_ready() is True
    assert store.count() == initial_count
    assert len(store.similarity_search("check-in", k=2)) >= 1

    # Diagnostics exposes sanitized last_error without raw OS paths
    diag = client.get("/api/health/knowledge", headers=admin_headers).json()
    assert diag["indexing"]["last_error"] is not None
    assert "D:\\internal" not in diag["indexing"]["last_error"]["message"]

    failed_audits = audit_repo.list_recent(limit=5, event_type="KB_REINDEX_FAILED")
    assert len(failed_audits) == 1


def test_step6c_concurrent_reindex_conflict_returns_409(isolated_kb_env):
    client, _docs_dir, _store, _audit = isolated_kb_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-lock-uid', 'admin@grandora.test', role='admin')}"}

    acquired_event = threading.Event()
    release_event = threading.Event()

    def _hold_ingest_lock():
        with KnowledgeService._ingest_lock:
            acquired_event.set()
            release_event.wait(timeout=5.0)

    holder = threading.Thread(target=_hold_ingest_lock)
    holder.start()
    try:
        assert acquired_event.wait(timeout=2.0)
        conflict_res = client.post("/api/health/knowledge/reindex", headers=admin_headers)
        assert conflict_res.status_code == 409
        assert "already in progress" in conflict_res.json()["detail"].lower()
    finally:
        release_event.set()
        holder.join(timeout=2.0)
