"""
Tests for modern Supabase Administrator Provisioning (SUPABASE_SECRET_KEY / sb_secret_...),
ECC P-256 ES256 JWKS verification, RBAC enforcement, forged-token rejection,
privilege-escalation prevention, and secret/log redaction.
"""

import time
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock

import httpx
import jwt as pyjwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.main import app
from app.core import auth as auth_mod
from app.core.config import get_settings
from app.core.logging_config import SensitiveDataFilter

# Make backend/scripts importable
SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import manage_admin  # noqa: E402


# -----------------------------------------------------------------------------
# 1. Administrator Provisioning Script (SUPABASE_SECRET_KEY / sb_secret_...)
# -----------------------------------------------------------------------------

def test_manage_admin_headers_modern_secret_vs_legacy_jwt():
    modern_key = "sb_secret_mock_key_for_unit_test_123456"
    modern_headers = manage_admin.get_admin_headers(modern_key)
    assert modern_headers["apikey"] == modern_key
    assert "Authorization" not in modern_headers

    legacy_jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"
    legacy_headers = manage_admin.get_admin_headers(legacy_jwt)
    assert legacy_headers["apikey"] == legacy_jwt
    assert legacy_headers["Authorization"] == f"Bearer {legacy_jwt}"


def test_manage_admin_resolves_secret_key_without_legacy_service_role(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://proj.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_only_modern_key_99999")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "")
    get_settings.cache_clear()
    try:
        url, key = manage_admin.resolve_admin_credentials()
        assert url == "https://proj.supabase.co"
        assert key == "sb_secret_only_modern_key_99999"
    finally:
        get_settings.cache_clear()


def test_manage_admin_create_promote_demote_and_secret_safety(monkeypatch, capsys):
    secret_val = "sb_secret_super_confidential_value_42"
    password_val = "AdminSecurePass!99"
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append({
            "method": request.method,
            "url": str(request.url),
            "headers": dict(request.headers),
            "body": json.loads(request.content.decode("utf-8")) if request.content else None,
        })
        if request.method == "GET" and "/auth/v1/admin/users" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "users": [
                        {
                            "id": "uuid-guest-001",
                            "email": "guest.promo@example.com",
                            "app_metadata": {"provider": "email", "role": "guest"},
                        }
                    ]
                },
            )
        if request.method == "POST" and "/auth/v1/admin/users" in str(request.url):
            return httpx.Response(201, json={"id": "uuid-admin-new", "email": "newadmin@example.com"})
        if request.method == "PUT" and "/auth/v1/admin/users/uuid-guest-001" in str(request.url):
            return httpx.Response(200, json={"id": "uuid-guest-001", "app_metadata": {"role": "admin"}})
        return httpx.Response(404, json={"message": "Not found"})

    client = httpx.Client(transport=httpx.MockTransport(handler))

    # Create admin using sb_secret_ key
    created = manage_admin.create_admin_user(
        "https://proj.supabase.co",
        secret_val,
        "newadmin@example.com",
        password_val,
        "Grandora Admin",
        http_client=client,
    )
    assert created is True

    # Promote existing user (merging existing app_metadata)
    found = manage_admin.find_user_by_email_or_id(
        "https://proj.supabase.co",
        secret_val,
        "guest.promo@example.com",
        http_client=client,
    )
    assert found is not None
    promoted = manage_admin.update_user_role(
        "https://proj.supabase.co",
        secret_val,
        found["id"],
        "admin",
        existing_app_metadata=found["app_metadata"],
        http_client=client,
    )
    assert promoted is True

    # Demote back to guest
    demoted = manage_admin.update_user_role(
        "https://proj.supabase.co",
        secret_val,
        found["id"],
        "guest",
        existing_app_metadata={"provider": "email", "role": "admin"},
        http_client=client,
    )
    assert demoted is True

    # Verify HTTP headers and payloads
    assert len(captured_requests) == 4
    for req in captured_requests:
        assert req["headers"].get("apikey") == secret_val
        assert "authorization" not in req["headers"]

    create_req = captured_requests[0]
    assert create_req["body"]["email_confirm"] is True
    assert create_req["body"]["app_metadata"] == {"role": "admin", "provider": "email"}

    promote_req = captured_requests[2]
    assert promote_req["body"]["app_metadata"] == {"provider": "email", "role": "admin"}

    demote_req = captured_requests[3]
    assert demote_req["body"]["app_metadata"] == {"provider": "email", "role": "guest"}

    # Verify secret key and password never appear in terminal output
    out = capsys.readouterr().out
    assert secret_val not in out
    assert password_val not in out


def test_sensitive_data_filter_redacts_sb_secret_and_apikey():
    raw = "Failed call with apikey=sb_secret_abc123XYZ789 and secret: topSecretValue"
    sanitized = SensitiveDataFilter.sanitize(raw)
    assert "sb_secret_abc123XYZ789" not in sanitized
    assert "topSecretValue" not in sanitized


def test_manage_admin_enforces_password_complexity():
    assert manage_admin.validate_admin_password("Short1!") is not None
    assert manage_admin.validate_admin_password("ALLUPPER123!") is not None
    assert manage_admin.validate_admin_password("alllower123!") is not None
    assert manage_admin.validate_admin_password("NoDigitsHere!") is not None
    assert manage_admin.validate_admin_password("NoSymbols123") is not None
    assert manage_admin.validate_admin_password("Grandora2026!") is None


# -----------------------------------------------------------------------------
# 2. ECC P-256 ES256 JWKS Verification, RBAC & Forged Token Tests
# -----------------------------------------------------------------------------

def _setup_es256_env(monkeypatch):
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    issuer = "https://es256-test.supabase.co/auth/v1"
    jwks_url = "https://es256-test.supabase.co/auth/v1/.well-known/jwks.json"

    monkeypatch.setenv("SUPABASE_URL", "https://es256-test.supabase.co")
    monkeypatch.setenv("SUPABASE_JWKS_URL", jwks_url)
    monkeypatch.setenv("SUPABASE_JWT_ISSUER", issuer)
    monkeypatch.setenv("SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setenv("SUPABASE_JWT_ALGORITHM", "ES256")
    get_settings.cache_clear()

    fake_signing_key = MagicMock()
    fake_signing_key.key = public_key
    fake_jwks_client = MagicMock()
    fake_jwks_client.get_signing_key_from_jwt.return_value = fake_signing_key
    monkeypatch.setattr(auth_mod, "get_jwk_client", lambda url: fake_jwks_client if url == jwks_url else None)
    return private_key, issuer


def _sign_es256(private_key, claims):
    return pyjwt.encode(claims, private_key, algorithm="ES256", headers={"kid": "p256-key-1"})


def test_es256_admin_rbac_forged_tokens_and_privilege_escalation(monkeypatch):
    private_key, issuer = _setup_es256_env(monkeypatch)
    now = int(time.time())

    try:
        with TestClient(app) as client:
            # 1. Valid ES256 Admin Token -> HTTP 200 across all protected admin APIs
            admin_token = _sign_es256(
                private_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "email": "admin@example.com",
                    "aud": "authenticated",
                    "iss": issuer,
                    "exp": now + 3600,
                    "app_metadata": {"role": "admin", "provider": "email"},
                    "user_metadata": {"full_name": "Hotel Admin"},
                },
            )
            admin_headers = {"Authorization": f"Bearer {admin_token}"}
            assert client.get("/api/inquiries", headers=admin_headers).status_code == 200
            assert client.get("/api/inquiries/stats", headers=admin_headers).status_code == 200
            assert client.get("/api/feedback", headers=admin_headers).status_code == 200
            assert client.get("/api/feedback/summary", headers=admin_headers).status_code == 200

            # 2. Ordinary ES256 Guest + Escalated user_metadata -> HTTP 403 Forbidden
            escalated_guest_token = _sign_es256(
                private_key,
                {
                    "sub": "22222222-2222-2222-2222-222222222222",
                    "email": "guest@example.com",
                    "aud": "authenticated",
                    "iss": issuer,
                    "exp": now + 3600,
                    "app_metadata": {"role": "guest"},
                    "user_metadata": {"role": "admin", "is_admin": True},
                },
            )
            guest_headers = {"Authorization": f"Bearer {escalated_guest_token}"}
            for ep in ["/api/inquiries", "/api/inquiries/stats", "/api/feedback", "/api/feedback/summary"]:
                resp = client.get(ep, headers=guest_headers)
                assert resp.status_code == 403
            assert client.patch("/api/inquiries/GRD-000001", json={"status": "Confirmed"}, headers=guest_headers).status_code == 403
            assert client.delete("/api/inquiries/GRD-000001", headers=guest_headers).status_code == 403

            # 3. Forged ES256 token signed by attacker EC private key -> HTTP 401
            attacker_key = ec.generate_private_key(ec.SECP256R1())
            forged_token = _sign_es256(
                attacker_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "aud": "authenticated",
                    "iss": issuer,
                    "exp": now + 3600,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {forged_token}"}).status_code == 401

            # 4. Wrong issuer -> HTTP 401
            wrong_iss = _sign_es256(
                private_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "aud": "authenticated",
                    "iss": "https://other-project.supabase.co/auth/v1",
                    "exp": now + 3600,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {wrong_iss}"}).status_code == 401

            # 5. Wrong audience -> HTTP 401
            wrong_aud = _sign_es256(
                private_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "aud": "anon",
                    "iss": issuer,
                    "exp": now + 3600,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {wrong_aud}"}).status_code == 401

            # 6. Expired token -> HTTP 401
            expired_token = _sign_es256(
                private_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "aud": "authenticated",
                    "iss": issuer,
                    "exp": now - 60,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {expired_token}"}).status_code == 401

            # 7. Missing sub claim -> HTTP 401
            missing_sub = _sign_es256(
                private_key,
                {
                    "aud": "authenticated",
                    "iss": issuer,
                    "exp": now + 3600,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {missing_sub}"}).status_code == 401

            # 8. Missing exp claim -> HTTP 401
            missing_exp = _sign_es256(
                private_key,
                {
                    "sub": "11111111-1111-1111-1111-111111111111",
                    "aud": "authenticated",
                    "iss": issuer,
                    "app_metadata": {"role": "admin"},
                },
            )
            assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {missing_exp}"}).status_code == 401
    finally:
        get_settings.cache_clear()
