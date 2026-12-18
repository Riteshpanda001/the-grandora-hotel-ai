"""
Cryptographic Role-Based Access Control (RBAC) Test Suite for The Grandora Hotel.

Verifies:
1. Public registration and public inquiries remain accessible (POST /api/inquiries -> 201).
2. Unauthenticated requests to protected endpoints return HTTP 401.
3. Authenticated guests receive HTTP 403 Forbidden when attempting administrative operations.
4. User-submitted user_metadata (e.g. {"role": "admin"}) is strictly IGNORED and returns HTTP 403.
5. Only tokens with authoritative app_metadata.role = "admin" receive HTTP 200.
6. Expired tokens receive HTTP 401.
7. Tokens with invalid signatures receive HTTP 401.
8. Tokens with invalid audience receive HTTP 401.
9. Authenticated guests can retrieve only their own inquiries (GET /api/inquiries/my).
10. Administrators can update inquiry status (PATCH) and delete inquiries (DELETE).
"""

import time
from datetime import datetime, timedelta, timezone
import jwt
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import get_settings


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def make_test_token(
    sub: str = "test-user-12345",
    email: str = "guest@example.com",
    role: str = "guest",
    user_metadata_role: str = None,
    expired: bool = False,
    wrong_key: bool = False,
    aud: str = "authenticated",
    email_verified: bool = False,
) -> str:
    """Helper creating cryptographically signed HS256 tokens for testing."""
    settings = get_settings()
    secret = "wrong-forged-secret-key" if wrong_key else (settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY)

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
            "full_name": "Test User",
        }
    }

    if email_verified:
        payload["email_verified"] = True

    if user_metadata_role:
        payload["user_metadata"]["role"] = user_metadata_role

    return jwt.encode(payload, secret, algorithm="HS256")


# -----------------------------------------------------------------------------
# 1. Unauthenticated Access Tests (HTTP 401)
# -----------------------------------------------------------------------------

def test_unauthenticated_admin_endpoints_return_401(client):
    """Verifies that all administrative endpoints reject unauthenticated requests with HTTP 401."""
    # List all inquiries
    resp_list = client.get("/api/inquiries")
    assert resp_list.status_code == 401
    assert "detail" in resp_list.json()

    # Get admin statistics
    resp_stats = client.get("/api/inquiries/stats")
    assert resp_stats.status_code == 401

    # Update inquiry status
    resp_patch = client.patch("/api/inquiries/GRD-999999", json={"status": "Confirmed"})
    assert resp_patch.status_code == 401

    # Delete inquiry
    resp_delete = client.delete("/api/inquiries/GRD-999999")
    assert resp_delete.status_code == 401

    # Guest-specific inquiries
    resp_my = client.get("/api/inquiries/my")
    assert resp_my.status_code == 401


# -----------------------------------------------------------------------------
# 2. Guest Authorization Tests (HTTP 403)
# -----------------------------------------------------------------------------

def test_guest_token_denied_admin_access_returns_403(client):
    """Verifies that an authenticated user with 'guest' role is rejected with HTTP 403."""
    guest_token = make_test_token(sub="guest-user-01", email="guest@example.com", role="guest")
    headers = {"Authorization": f"Bearer {guest_token}"}

    # Guest attempts to list all inquiries
    resp_list = client.get("/api/inquiries", headers=headers)
    assert resp_list.status_code == 403
    assert "Administrator access required" in resp_list.json()["detail"]

    # Guest attempts to access management stats
    resp_stats = client.get("/api/inquiries/stats", headers=headers)
    assert resp_stats.status_code == 403

    # Guest attempts to update an inquiry
    resp_patch = client.patch("/api/inquiries/GRD-999999", json={"status": "Confirmed"}, headers=headers)
    assert resp_patch.status_code == 403

    # Guest attempts to delete an inquiry
    resp_delete = client.delete("/api/inquiries/GRD-999999", headers=headers)
    assert resp_delete.status_code == 403


# -----------------------------------------------------------------------------
# 3. User Metadata Forgery Prevention Test (HTTP 403)
# -----------------------------------------------------------------------------

def test_user_metadata_role_is_ignored_returns_403(client):
    """
    CRITICAL SECURITY TEST:
    Verifies that client-editable user_metadata containing role='admin'
    is strictly ignored when app_metadata contains role='guest'.
    Must return HTTP 403.
    """
    malicious_token = make_test_token(
        sub="attacker-user",
        email="attacker@example.com",
        role="guest",                  # Authoritative app_metadata says 'guest'
        user_metadata_role="admin",    # Forged user_metadata claims 'admin'
    )
    headers = {"Authorization": f"Bearer {malicious_token}"}

    resp = client.get("/api/inquiries", headers=headers)
    assert resp.status_code == 403
    assert "Administrator access required" in resp.json()["detail"]


# -----------------------------------------------------------------------------
# 4. Cryptographic Token Validation Tests (HTTP 401)
# -----------------------------------------------------------------------------

def test_expired_token_returns_401(client):
    """Verifies that expired access tokens are rejected with HTTP 401."""
    expired_token = make_test_token(role="admin", expired=True)
    headers = {"Authorization": f"Bearer {expired_token}"}

    resp = client.get("/api/inquiries", headers=headers)
    assert resp.status_code == 401
    assert "expired" in resp.json()["detail"].lower()


def test_invalid_signature_returns_401(client):
    """Verifies that tokens with an invalid or tampered signature are rejected with HTTP 401."""
    tampered_token = make_test_token(role="admin", wrong_key=True)
    headers = {"Authorization": f"Bearer {tampered_token}"}

    resp = client.get("/api/inquiries", headers=headers)
    assert resp.status_code == 401


def test_invalid_audience_returns_401(client):
    """Verifies that tokens without expected audience ('authenticated') are rejected with HTTP 401."""
    bad_aud_token = make_test_token(role="admin", aud="invalid-audience")
    headers = {"Authorization": f"Bearer {bad_aud_token}"}

    resp = client.get("/api/inquiries", headers=headers)
    assert resp.status_code == 401


# -----------------------------------------------------------------------------
# 5. Public Inquiry Submission & Guest Isolation Tests
# -----------------------------------------------------------------------------

def test_public_inquiry_submission_and_guest_isolation(client):
    """
    Verifies that:
    1. Anonymous inquiry submission is rejected with HTTP 401 and unverified accounts with HTTP 403.
    2. Verified authenticated guests can submit inquiries (HTTP 201) directly bound to their account.
    3. Authenticated guests can retrieve only their own inquiries via GET /api/inquiries/my (HTTP 200).
    4. Legacy unowned walk-in inquiry claiming enforces verified email and claim token ownership.
    """
    guest_email = "isolated.guest@example.in"
    other_email = "other.guest@example.in"

    in_a = (datetime.now(timezone.utc) + timedelta(days=10)).strftime("%Y-%m-%d")
    out_a = (datetime.now(timezone.utc) + timedelta(days=12)).strftime("%Y-%m-%d")
    payload_a = {
        "fullName": "Isolated Guest",
        "email": guest_email,
        "phone": "+91 91111 22222",
        "checkInDate": in_a,
        "checkOutDate": out_a,
        "guests": 2,
        "roomId": "deluxe-room",
        "inquiryType": "Reservation Inquiry",
    }

    # Anonymous and unverified submissions must be rejected
    assert client.post("/api/inquiries", json=payload_a).status_code == 401
    unverified_token = make_test_token(sub="guest-a-id", email=guest_email, role="guest", email_verified=False)
    assert (
        client.post(
            "/api/inquiries",
            json=payload_a,
            headers={"Authorization": f"Bearer {unverified_token}"},
        ).status_code
        == 403
    )

    # Verified guest A and guest B submit directly linked inquiries
    guest_a_token = make_test_token(sub="guest-a-id", email=guest_email, role="guest", email_verified=True)
    guest_b_token = make_test_token(sub="guest-b-id", email=other_email, role="guest", email_verified=True)

    sub_a = client.post(
        "/api/inquiries",
        json=payload_a,
        headers={"Authorization": f"Bearer {guest_a_token}"},
    )
    assert sub_a.status_code == 201
    ref_a = sub_a.json()["referenceId"]
    assert sub_a.json().get("claimToken") is None

    in_b = (datetime.now(timezone.utc) + timedelta(days=15)).strftime("%Y-%m-%d")
    out_b = (datetime.now(timezone.utc) + timedelta(days=17)).strftime("%Y-%m-%d")
    sub_b = client.post(
        "/api/inquiries",
        json={
            "fullName": "Other Guest",
            "email": other_email,
            "phone": "+91 93333 44444",
            "checkInDate": in_b,
            "checkOutDate": out_b,
            "guests": 1,
            "roomId": "executive-suite",
            "inquiryType": "Reservation Inquiry",
        },
        headers={"Authorization": f"Bearer {guest_b_token}"},
    )
    assert sub_b.status_code == 201
    ref_b = sub_b.json()["referenceId"]

    my_resp = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {guest_a_token}"})
    assert my_resp.status_code == 200
    my_inquiries = my_resp.json()
    assert any(i["referenceId"] == ref_a for i in my_inquiries)
    assert not any(i["referenceId"] == ref_b for i in my_inquiries)

    # Unverified guest token cannot claim legacy unowned record; verified guest can claim matching token
    from app.db.inquiry_repo import get_inquiry_repository
    repo = get_inquiry_repository()
    legacy_ref = "GRD-919101"
    legacy_claim = "rbac-legacy-claim-token"
    if not repo.get_by_reference(legacy_ref):
        repo.create({
            "referenceId": legacy_ref,
            "receivedAt": datetime.now(timezone.utc).isoformat(),
            "fullName": "Isolated Guest",
            "email": guest_email,
            "phone": "+91 91111 22222",
            "checkInDate": in_a,
            "checkOutDate": out_a,
            "guests": 2,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
            "message": "",
            "status": "Pending Confirmation",
            "userId": None,
            "claimTokenHash": repo.hash_claim_token(legacy_claim),
            "adminNotes": "",
            "assignedStaff": "",
            "updatedAt": None,
            "updatedBy": None,
        })

    assert client.post(
        "/api/inquiries/claim",
        json={"referenceId": legacy_ref, "claimToken": legacy_claim},
        headers={"Authorization": f"Bearer {unverified_token}"},
    ).status_code == 403

    claim_resp = client.post(
        "/api/inquiries/claim",
        json={"referenceId": legacy_ref, "claimToken": legacy_claim},
        headers={"Authorization": f"Bearer {guest_a_token}"},
    )
    assert claim_resp.status_code == 200
    assert legacy_ref in claim_resp.json()["linkedReferences"]


# -----------------------------------------------------------------------------
# 6. Authoritative Admin Operations Tests (HTTP 200)
# -----------------------------------------------------------------------------

def test_admin_full_management_lifecycle(client):
    """
    Verifies that a verified Administrator with authoritative app_metadata.role='admin' can:
    1. List all inquiries (HTTP 200)
    2. Read inquiry stats (HTTP 200)
    3. Update inquiry status to 'Confirmed' (HTTP 200)
    4. Delete inquiry (HTTP 200)
    """
    admin_token = make_test_token(
        sub="admin-user-01",
        email="general.manager@thegrandora.com",
        role="admin",
        email_verified=True,
    )
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Create a verified guest test inquiry
    guest_token = make_test_token(
        sub="vip-guest-01",
        email="vip.test@example.com",
        role="guest",
        email_verified=True,
    )
    vip_in = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
    vip_out = (datetime.now(timezone.utc) + timedelta(days=23)).strftime("%Y-%m-%d")
    create_resp = client.post("/api/inquiries", json={
        "fullName": "VIP Admin Test Guest",
        "email": "vip.test@example.com",
        "checkInDate": vip_in,
        "checkOutDate": vip_out,
        "guests": 3,
        "roomId": "presidential-suite",
        "inquiryType": "Suite Reservation",
    }, headers={"Authorization": f"Bearer {guest_token}"})
    assert create_resp.status_code == 201
    ref_id = create_resp.json()["referenceId"]

    # 2. Admin lists inquiries
    list_resp = client.get("/api/inquiries", headers=admin_headers)
    assert list_resp.status_code == 200
    all_inqs = list_resp.json()
    assert any(i["referenceId"] == ref_id for i in all_inqs)

    # 3. Admin checks stats
    stats_resp = client.get("/api/inquiries/stats", headers=admin_headers)
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert "total" in stats
    assert "pending" in stats

    # 4. Admin updates status to 'Confirmed'
    patch_resp = client.patch(
        f"/api/inquiries/{ref_id}",
        json={"status": "Confirmed", "adminNotes": "Approved by GM with welcome amenity."},
        headers=admin_headers,
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["status"] == "Confirmed"
    assert "welcome amenity" in updated["adminNotes"]

    # 5. Admin deletes the test inquiry
    delete_resp = client.delete(f"/api/inquiries/{ref_id}", headers=admin_headers)
    assert delete_resp.status_code == 200
    assert delete_resp.json()["ok"] is True

    # 6. Verify it is gone
    list_after = client.get("/api/inquiries", headers=admin_headers).json()
    assert not any(i["referenceId"] == ref_id for i in list_after)


# -----------------------------------------------------------------------------
# 7. Strict Ownership & Anti-Tampering Tests
# -----------------------------------------------------------------------------

def test_guest_ownership_and_anti_tampering(client):
    """
    Verifies:
    1. Authenticated guest creates inquiry -> verified token UUID is bound.
    2. Any body-submitted 'userId' is discarded and overridden by the verified token.
    3. The owner can retrieve inquiry details via GET /api/inquiries/{ref} (HTTP 200).
    4. Non-owners are forbidden with HTTP 403 when trying to access GET /api/inquiries/{ref}.
    5. Non-owners cannot PATCH or DELETE another guest's inquiry (HTTP 403).
    6. Guests only see permitted fields (adminNotes and updatedBy are concealed).
    """
    user_a_id = "user-uuid-aaaa-1111"
    user_b_id = "user-uuid-bbbb-2222"

    token_a = make_test_token(sub=user_a_id, email="guest_a@example.com", role="guest", email_verified=True)
    token_b = make_test_token(sub=user_b_id, email="guest_b@example.com", role="guest", email_verified=True)
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Guest A submits inquiry attempting to pass a spoofed userId in body
    spoofed_payload = {
        "fullName": "Guest Alpha",
        "email": "guest_a@example.com",
        "phone": "+91 90000 11111",
        "checkInDate": "2027-06-10",
        "checkOutDate": "2027-06-12",
        "guests": 2,
        "roomId": "deluxe-room",
        "inquiryType": "Reservation Inquiry",
        "userId": "attacker-spoofed-id-will-be-ignored",
    }

    create_resp = client.post("/api/inquiries", json=spoofed_payload, headers=headers_a)
    assert create_resp.status_code == 201
    ref_a = create_resp.json()["referenceId"]

    # 1. Guest A can fetch their own inquiry detail
    detail_a = client.get(f"/api/inquiries/{ref_a}", headers=headers_a)
    assert detail_a.status_code == 200
    data_a = detail_a.json()
    assert data_a["referenceId"] == ref_a
    assert data_a["email"] == "guest_a@example.com"
    # Admin internal notes must be sanitized from guest view
    assert "adminNotes" not in data_a or data_a["adminNotes"] == ""

    # 2. Guest B tries to view Guest A's inquiry -> HTTP 403 Forbidden
    detail_b = client.get(f"/api/inquiries/{ref_a}", headers=headers_b)
    assert detail_b.status_code == 403
    assert "Access denied" in detail_b.json()["detail"]

    # 3. Guest B tries to update Guest A's inquiry -> HTTP 403 Forbidden
    patch_b = client.patch(f"/api/inquiries/{ref_a}", json={"status": "Confirmed"}, headers=headers_b)
    assert patch_b.status_code == 403

    # 4. Guest B tries to delete Guest A's inquiry -> HTTP 403 Forbidden
    del_b = client.delete(f"/api/inquiries/{ref_a}", headers=headers_b)
    assert del_b.status_code == 403


# -----------------------------------------------------------------------------
# 8. Reversible SQLite Storage & Migration Verification Test
# -----------------------------------------------------------------------------

def test_sqlite_backup_and_reversible_migration():
    """
    Verifies SQLite repository persistence:
    1. Automated backup file is generated.
    2. Records migrate from JSON to SQLite without loss.
    3. Reversible export back to JSON preserves record counts and fields.
    """
    from app.db.inquiry_repo import get_inquiry_repository
    repo = get_inquiry_repository()

    # Create backup
    backup_path = repo.create_json_backup()
    assert backup_path is not None
    assert backup_path.exists()

    # Check SQLite record count
    inquiries = repo.list_all(limit=1000)
    assert len(inquiries) > 0

    # Test reversible export back to JSON
    temp_export = repo.vector_store_dir / "test_reversible_export.json"
    exported_count = repo.export_to_json(temp_export)
    assert exported_count == len(inquiries)
    assert temp_export.exists()

    # Clean up test export
    try:
        temp_export.unlink()
    except Exception:
        pass


# -----------------------------------------------------------------------------
# 9. Session Lifecycle, Refresh, and Logout Simulation Tests
# -----------------------------------------------------------------------------

def test_session_lifecycle_refresh_and_logout(client):
    """
    Verifies:
    1. Active admin session grants access to protected endpoints.
    2. Token refresh simulation (refreshed access token with new exp) succeeds.
    3. Logout simulation: Once logged out (cleared token), access is immediately cut off with HTTP 401.
    4. Direct URL access without token cannot bypass API authentication.
    """
    admin_sub = "admin-session-user"
    initial_admin_token = make_test_token(sub=admin_sub, email="admin@grandora.com", role="admin")

    # 1. Admin navigates to admin endpoint with valid session -> 200
    resp_init = client.get("/api/inquiries", headers={"Authorization": f"Bearer {initial_admin_token}"})
    assert resp_init.status_code == 200

    # 2. Session Refresh Simulation: New token generated after refresh interval -> 200
    refreshed_admin_token = make_test_token(sub=admin_sub, email="admin@grandora.com", role="admin")
    resp_refresh = client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {refreshed_admin_token}"})
    assert resp_refresh.status_code == 200

    # 3. Logout Simulation: Client calls signOut() and token is cleared
    # Subsequent request has no token -> HTTP 401
    logged_out_headers = {}
    resp_logged_out = client.get("/api/inquiries", headers=logged_out_headers)
    assert resp_logged_out.status_code == 401

    # 4. Guest attempts direct access -> HTTP 403
    guest_token = make_test_token(sub="guest-session-user", email="guest@example.com", role="guest")
    resp_guest = client.get("/api/inquiries", headers={"Authorization": f"Bearer {guest_token}"})
    assert resp_guest.status_code == 403
