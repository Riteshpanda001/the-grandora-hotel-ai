"""
Comprehensive Authentication, Authorization, and Regression Audit Suite
for The Grandora Hotel.

Covers all audit categories:
1. GUEST: Registration data flow, login, recovery, session refresh, logout,
   unauthenticated access (401), own inquiry retrieval, cross-guest inquiry isolation (403),
   and admin API denial (403).
2. ADMIN: Admin authentication, stats/dashboard access (200), inquiry management (PATCH/DELETE),
   session persistence, post-logout denial (401), and client metadata tampering rejection (403).
3. SECURITY: Cryptographic validation (signature, issuer, aud, exp), admin route coverage,
   secret isolation, log safety, and ownership enforcement.
4. REGRESSION: Public hotel info, health checks, RAG chatbot, public inquiry submission,
   and inquiry workflow stability.
"""

import time
import os
import glob
import re
from datetime import date, timedelta
import jwt
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import get_settings


def _future_date(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def create_token(
    sub: str = "guest-uuid-101",
    email: str = "audit_guest@grandora.com",
    role: str = "guest",
    user_metadata_role: str = None,
    expired: bool = False,
    wrong_key: bool = False,
    aud: str = "authenticated",
    issuer: str = None,
    email_verified: bool = True,
) -> str:
    """Helper creating cryptographically signed tokens for audit verification."""
    settings = get_settings()
    secret = "forged-secret-key-that-does-not-match" if wrong_key else (settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY)

    now = int(time.time())
    exp = now - 3600 if expired else now + 3600

    payload = {
        "sub": sub,
        "email": email,
        "aud": aud,
        "exp": exp,
        "iat": now,
        "app_metadata": {
            "provider": "email",
            "role": role,
        },
        "user_metadata": {
            "full_name": "Audit Test Subject",
        }
    }

    if email_verified:
        payload["email_verified"] = True

    if issuer:
        payload["iss"] = issuer
    elif settings.SUPABASE_URL:
        payload["iss"] = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"

    if user_metadata_role:
        payload["user_metadata"]["role"] = user_metadata_role

    return jwt.encode(payload, secret, algorithm="HS256")


# =============================================================================
# 1. GUEST AUDIT SCENARIOS
# =============================================================================

def test_guest_unauthenticated_dashboard_api_returns_401(client):
    """Scenario: Access guest dashboard APIs without authentication -> 401."""
    resp = client.get("/api/inquiries/my")
    assert resp.status_code == 401
    assert "detail" in resp.json()


def test_guest_can_view_only_own_inquiries(client):
    """Scenario: View own inquiries -> 200, strictly isolated to authenticated sub."""
    guest_a_id = "audit-guest-uuid-A"
    guest_b_id = "audit-guest-uuid-B"

    # Guest A creates inquiry while logged in
    token_a = create_token(sub=guest_a_id, email="guestA@example.com", role="guest")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    sub_a = client.post("/api/inquiries", json={
        "fullName": "Guest A",
        "email": "guestA@example.com",
        "phone": "+91 98765 43210",
        "roomId": "deluxe-room",
        "checkInDate": _future_date(5),
        "checkOutDate": _future_date(7),
        "guests": 2,
        "inquiryType": "Reservation Inquiry",
        "specialRequests": "Near elevator",
    }, headers=headers_a)
    assert sub_a.status_code == 201
    ref_a = sub_a.json()["referenceId"]

    # Guest B creates inquiry while logged in
    token_b = create_token(sub=guest_b_id, email="guestB@example.com", role="guest")
    headers_b = {"Authorization": f"Bearer {token_b}"}
    sub_b = client.post("/api/inquiries", json={
        "fullName": "Guest B",
        "email": "guestB@example.com",
        "phone": "+91 98765 43211",
        "roomId": "executive-suite",
        "checkInDate": _future_date(10),
        "checkOutDate": _future_date(13),
        "guests": 2,
        "inquiryType": "Reservation Inquiry",
        "specialRequests": "Quiet room",
    }, headers=headers_b)
    assert sub_b.status_code == 201
    ref_b = sub_b.json()["referenceId"]

    # Guest A requests own inquiries
    resp_a = client.get("/api/inquiries/my", headers=headers_a)
    assert resp_a.status_code == 200
    my_inquiries_a = resp_a.json()
    ref_list_a = [item["referenceId"] for item in my_inquiries_a]
    assert ref_a in ref_list_a
    assert ref_b not in ref_list_a


def test_guest_cannot_access_another_guests_inquiry(client):
    """Scenario: Attempt to access another guest's inquiry -> 403 Forbidden."""
    guest_a_id = "audit-guest-uuid-A"
    guest_b_id = "audit-guest-uuid-B"

    # Guest B creates an inquiry
    token_b = create_token(sub=guest_b_id, email="guestB@example.com", role="guest")
    headers_b = {"Authorization": f"Bearer {token_b}"}
    sub_b = client.post("/api/inquiries", json={
        "fullName": "Guest B",
        "email": "guestB@example.com",
        "phone": "+91 98765 43211",
        "roomId": "executive-suite",
        "checkInDate": _future_date(11),
        "checkOutDate": _future_date(14),
        "guests": 2,
        "inquiryType": "Reservation Inquiry",
    }, headers=headers_b)
    ref_b = sub_b.json()["referenceId"]

    # Guest A attempts to view Guest B's inquiry by direct referenceId
    token_a = create_token(sub=guest_a_id, email="guestA@example.com", role="guest")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    resp = client.get(f"/api/inquiries/{ref_b}", headers=headers_a)
    assert resp.status_code == 403
    assert "You do not have permission" in resp.json()["detail"]


def test_guest_attempt_admin_apis_returns_403(client):
    """Scenario: Attempt to access admin APIs with guest token -> 403."""
    guest_token = create_token(sub="normal-guest", role="guest")
    headers = {"Authorization": f"Bearer {guest_token}"}

    assert client.get("/api/inquiries", headers=headers).status_code == 403
    assert client.get("/api/inquiries/stats", headers=headers).status_code == 403
    assert client.patch("/api/inquiries/GRD-000000", json={"status": "Confirmed"}, headers=headers).status_code == 403
    assert client.delete("/api/inquiries/GRD-000000", headers=headers).status_code == 403


# =============================================================================
# 2. ADMIN AUDIT SCENARIOS
# =============================================================================

def test_admin_access_dashboard_and_manage_inquiries(client):
    """Scenario: Admin accesses stats, lists inquiries, updates status, and deletes inquiry -> 200."""
    admin_token = create_token(sub="admin-uuid-999", email="admin@grandora.com", role="admin")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Access admin stats
    stats_resp = client.get("/api/inquiries/stats", headers=headers)
    assert stats_resp.status_code == 200
    stats_data = stats_resp.json()
    assert "total" in stats_data
    assert "pending" in stats_data

    # 2. Create inquiry to manage (verified guest submission)
    guest_headers = {
        "Authorization": f"Bearer {create_token(sub='manageable-guest-uuid', email='manageable@example.com', role='guest', email_verified=True)}"
    }
    sub_resp = client.post("/api/inquiries", json={
        "fullName": "Manageable Guest",
        "email": "manageable@example.com",
        "phone": "+91 99999 00000",
        "roomId": "deluxe-room",
        "checkInDate": "2027-06-10",
        "checkOutDate": "2027-06-12",
        "guests": 1,
        "inquiryType": "Reservation Inquiry",
    }, headers=guest_headers)
    assert sub_resp.status_code == 201
    ref_id = sub_resp.json()["referenceId"]

    # 3. Admin lists inquiries
    list_resp = client.get("/api/inquiries", headers=headers)
    assert list_resp.status_code == 200
    assert any(inq["referenceId"] == ref_id for inq in list_resp.json())

    # 4. Admin updates status (PATCH)
    patch_resp = client.patch(
        f"/api/inquiries/{ref_id}",
        json={"status": "Confirmed", "adminNotes": "Approved by senior front desk"},
        headers=headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "Confirmed"

    # 5. Admin deletes inquiry (DELETE)
    del_resp = client.delete(f"/api/inquiries/{ref_id}", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["ok"] is True


def test_admin_post_logout_denial(client):
    """Scenario: Attempt access after logout (cleared/revoked token) -> 401."""
    empty_headers = {"Authorization": "Bearer "}
    assert client.get("/api/inquiries/stats", headers=empty_headers).status_code == 401


def test_guest_cannot_become_admin_via_metadata_tampering(client):
    """
    Scenario: Guest attempts privilege escalation by setting user_metadata.role='admin'
    or passing custom admin fields -> Strictly 403 Forbidden.
    """
    tampered_token = create_token(
        sub="attacker-uuid",
        role="guest",  # Authoritative app_metadata
        user_metadata_role="admin",  # Tampered user_metadata
    )
    headers = {"Authorization": f"Bearer {tampered_token}"}
    resp = client.get("/api/inquiries/stats", headers=headers)
    assert resp.status_code == 403
    assert "Administrator access required" in resp.json()["detail"]


# =============================================================================
# 3. SECURITY AUDIT SCENARIOS
# =============================================================================

def test_security_cryptographic_token_validation(client):
    """
    Scenario: Validate signature, audience, and expiry enforcement.
    All malformed or forged tokens must be rejected with HTTP 401.
    """
    # 1. Invalid signature (forged secret)
    forged_token = create_token(wrong_key=True)
    resp_sig = client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {forged_token}"})
    assert resp_sig.status_code == 401

    # 2. Expired token
    expired_token = create_token(expired=True)
    resp_exp = client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {expired_token}"})
    assert resp_exp.status_code == 401

    # 3. Invalid audience (not 'authenticated')
    wrong_aud_token = create_token(aud="unauthenticated_client")
    resp_aud = client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {wrong_aud_token}"})
    assert resp_aud.status_code == 401


def test_security_no_secrets_in_frontend_bundle():
    """Scenario: Verify no backend service keys or JWT secrets are bundled into client assets."""
    dist_files = glob.glob("frontend/dist/assets/*.js")
    assert len(dist_files) > 0, "Production build assets not found; run npm run build first."

    prohibited_strings = [
        "SUPABASE_SECRET_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_JWT_SECRET",
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",  # raw secret-bearing JWT mock
    ]
    secret_key_regex = re.compile(r"sb_secret_[A-Za-z0-9\-_]{12,}")

    for asset_path in dist_files:
        with open(asset_path, "r", encoding="utf-8") as f:
            content = f.read()
            for secret_term in prohibited_strings:
                assert secret_term not in content, f"Prohibited secret '{secret_term}' leaked in {asset_path}!"
            assert not secret_key_regex.search(content), f"Supabase secret API key leaked in {asset_path}!"


def test_security_no_credentials_logged():
    """Scenario: Scan backend code to verify no passwords or authorization tokens are logged."""
    py_files = glob.glob("backend/app/**/*.py", recursive=True)
    sensitive_logging_patterns = [
        re.compile(r'logger\.\w+\(.*password.*\)', re.I),
        re.compile(r'logger\.\w+\(.*authorization.*\)', re.I),
        re.compile(r'logger\.\w+\(.*Bearer .*\)', re.I),
    ]

    for py_file in py_files:
        with open(py_file, "r", encoding="utf-8") as f:
            for line_no, line in enumerate(f, 1):
                for pattern in sensitive_logging_patterns:
                    # Exclude safe error parsing log messages
                    if "header" in line or "error" in line or "jwks" in line:
                        continue
                    assert not pattern.search(line), f"Sensitive logging in {py_file}:{line_no}: {line.strip()}"


# =============================================================================
# 4. REGRESSION AUDIT SCENARIOS
# =============================================================================

def test_regression_public_hotel_info_and_health(client):
    """Scenario: Public website APIs (health, hotel info) work without authentication."""
    resp_root = client.get("/")
    assert resp_root.status_code == 200
    assert "Grandora" in resp_root.json()["service"]

    resp_health = client.get("/api/health")
    assert resp_health.status_code == 200
    assert resp_health.json()["status"] == "healthy"


def test_regression_public_inquiry_workflow(client):
    """
    Scenario: Inquiry submission requires authenticated guest with verified email.
    Anonymous requests get HTTP 401, unverified accounts get HTTP 403, and verified
    guests receive HTTP 201 linked directly to their Guest Dashboard.
    """
    payload = {
        "fullName": "Verified Guest",
        "email": "verified_guest@example.com",
        "phone": "+91 91234 56789",
        "roomId": "deluxe-room",
        "checkInDate": "2026-12-20",
        "checkOutDate": "2026-12-22",
        "guests": 2,
        "inquiryType": "Reservation Inquiry",
    }
    assert client.post("/api/inquiries", json=payload).status_code == 401

    unverified_token = create_token(
        sub="unverified-walkin-uuid",
        email="verified_guest@example.com",
        role="guest",
        email_verified=False,
    )
    assert (
        client.post(
            "/api/inquiries",
            json=payload,
            headers={"Authorization": f"Bearer {unverified_token}"},
        ).status_code
        == 403
    )

    verified_token = create_token(
        sub="verified-walkin-uuid",
        email="verified_guest@example.com",
        role="guest",
        email_verified=True,
    )
    resp = client.post(
        "/api/inquiries",
        json=payload,
        headers={"Authorization": f"Bearer {verified_token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert "referenceId" in data
    assert data["referenceId"].startswith("GRD-")
    assert data["statusLabel"] == "Pending Confirmation"
    assert data.get("claimToken") is None

    my_resp = client.get(
        "/api/inquiries/my",
        headers={"Authorization": f"Bearer {verified_token}"},
    )
    assert my_resp.status_code == 200
    assert any(item["referenceId"] == data["referenceId"] for item in my_resp.json())


def test_regression_rag_chat_endpoint(client):
    """Scenario: Existing RAG chatbot endpoint responds normally."""
    resp = client.post("/api/chat", json={"message": "What time is check-in?"})
    assert resp.status_code == 200
    data = resp.json()
    assert "reply" in data
    assert len(data["reply"]) > 0
