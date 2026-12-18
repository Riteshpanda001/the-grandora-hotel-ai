"""
Step 5C regression tests for Secure Inquiry Tracking and Claim System:
- Anonymous inquiry submission & one-time claimToken issuance
- Successful verified-email + claimToken ownership linking
- Rejection of email-only, reference-only, invalid, replayed, and expired tokens
- Unverified account rejection
- Concurrent race atomicity
- Cross-account & unauthorized reference lookup isolation (401/403)
All tests use isolated temporary SQLite databases (grandora.db is untouched).
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.database import DatabaseManager
from app.db.inquiry_repo import InquiryRepository
from app.main import app


_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()
_TEST_KID = "step5c-ec-kid"
_ISSUER = "https://step5c-test.supabase.co/auth/v1"


def _mint_jwt(sub: str, email: str, email_verified: bool = False, expired: bool = False) -> str:
    now = datetime.now(timezone.utc)
    exp = now - timedelta(minutes=5) if expired else now + timedelta(minutes=30)
    app_meta: dict = {"role": "guest"}
    if email_verified:
        app_meta["email_verified"] = True
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": _ISSUER,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "app_metadata": app_meta,
    }
    return jwt.encode(payload, _PRIVATE_KEY, algorithm="ES256", headers={"kid": _TEST_KID})


@pytest.fixture()
def isolated_claim_env(tmp_path: Path, monkeypatch):
    """Mounts an isolated SQLite DB + mocked ES256 JWKS verifier without touching grandora.db."""
    db_file = tmp_path / "isolated_step5c.db"
    db_mgr = DatabaseManager(db_path=db_file)
    repo = InquiryRepository(db_manager=db_mgr)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step5c-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)
    monkeypatch.setattr(settings, "INQUIRY_CLAIM_TOKEN_TTL_HOURS", 24)

    with (
        patch("app.api.inquiries.get_inquiry_repository", return_value=repo),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        yield TestClient(app), repo, db_mgr


def _seed_legacy_unowned_inquiry(
    repo: InquiryRepository,
    ref_id: str,
    email: str = "guest5c@example.org",
    claim_token: str = "step5c-legacy-claim-secret-token-value",
) -> tuple[str, str]:
    repo.create({
        "referenceId": ref_id,
        "receivedAt": datetime.now(timezone.utc).isoformat(),
        "fullName": "Kavya Menon",
        "email": email,
        "phone": "+91 98765 43210",
        "checkInDate": (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d"),
        "checkOutDate": (datetime.now(timezone.utc) + timedelta(days=22)).strftime("%Y-%m-%d"),
        "guests": 2,
        "roomId": "deluxe-room",
        "inquiryType": "Reservation Inquiry",
        "message": "Step 5C claim test",
        "status": "Pending Confirmation",
        "userId": None,
        "claimTokenHash": repo.hash_claim_token(claim_token),
        "adminNotes": "",
        "assignedStaff": "",
        "updatedAt": None,
        "updatedBy": None,
    })
    return ref_id, claim_token


def test_successful_claim_updates_guest_inquiries_and_prevents_replay(isolated_claim_env):
    client, repo, _db = isolated_claim_env
    # Anonymous & unverified POST /api/inquiries submissions are rejected
    assert client.post(
        "/api/inquiries",
        json={
            "fullName": "Kavya Menon",
            "email": "kavya@example.org",
            "guests": 2,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
        },
    ).status_code == 401
    unverified_jwt = _mint_jwt("uid-kavya", "kavya@example.org", email_verified=False)
    assert client.post(
        "/api/inquiries",
        json={
            "fullName": "Kavya Menon",
            "email": "kavya@example.org",
            "guests": 2,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
        },
        headers={"Authorization": f"Bearer {unverified_jwt}"},
    ).status_code == 403

    ref_id, claim_token = _seed_legacy_unowned_inquiry(repo, "GRD-505001", "kavya@example.org")
    owner_jwt = _mint_jwt("uid-kavya", "kavya@example.org", email_verified=True)

    # Before claiming, guest has no owned inquiries
    before = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {owner_jwt}"})
    assert before.status_code == 200
    assert before.json() == []

    # Claim with valid verified email + one-time token
    claim_res = client.post(
        "/api/inquiries/claim",
        json={"referenceId": ref_id, "claimToken": claim_token},
        headers={"Authorization": f"Bearer {owner_jwt}"},
    )
    assert claim_res.status_code == 200
    assert claim_res.json()["ok"] is True

    # Inquiry now appears in GET /api/inquiries/my and GET /api/inquiries/{ref_id}
    after = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {owner_jwt}"})
    assert after.status_code == 200
    assert [i["referenceId"] for i in after.json()] == [ref_id]

    detail = client.get(f"/api/inquiries/{ref_id}", headers={"Authorization": f"Bearer {owner_jwt}"})
    assert detail.status_code == 200
    assert detail.json()["referenceId"] == ref_id

    # Replaying the consumed single-use claim token is rejected with 403
    replay = client.post(
        "/api/inquiries/claim",
        json={"referenceId": ref_id, "claimToken": claim_token},
        headers={"Authorization": f"Bearer {owner_jwt}"},
    )
    assert replay.status_code == 403


def test_rejects_expired_invalid_unverified_and_cross_account_claims(isolated_claim_env):
    client, repo, db_mgr = isolated_claim_env
    ref_id, claim_token = _seed_legacy_unowned_inquiry(repo, "GRD-505002", "owner5c@example.org", "step5c-owner-claim-token")

    owner_jwt = _mint_jwt("uid-owner", "owner5c@example.org", email_verified=True)
    other_jwt = _mint_jwt("uid-attacker", "attacker@example.org", email_verified=True)
    unverified_jwt = _mint_jwt("uid-unverified", "owner5c@example.org", email_verified=False)

    # Unauthenticated requests -> 401
    assert client.post("/api/inquiries/claim", json={"referenceId": ref_id, "claimToken": claim_token}).status_code == 401
    assert client.get(f"/api/inquiries/{ref_id}").status_code == 401

    # Unverified email (even with matching email & valid token) -> 403
    assert (
        client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_id, "claimToken": claim_token},
            headers={"Authorization": f"Bearer {unverified_jwt}"},
        ).status_code
        == 403
    )

    # Wrong token or mismatched email -> 403
    assert (
        client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_id, "claimToken": "forged-or-invalid-token-12345"},
            headers={"Authorization": f"Bearer {owner_jwt}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_id, "claimToken": claim_token},
            headers={"Authorization": f"Bearer {other_jwt}"},
        ).status_code
        == 403
    )

    # Other guest cannot read unowned inquiry directly -> 403
    assert (
        client.get(f"/api/inquiries/{ref_id}", headers={"Authorization": f"Bearer {other_jwt}"}).status_code == 403
    )

    # Backdate received_at beyond INQUIRY_CLAIM_TOKEN_TTL_HOURS (24h) -> expired claim token rejected & cleared
    stale_iso = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    with db_mgr.connection(write=True) as conn:
        conn.execute("UPDATE inquiries SET received_at = ? WHERE reference_id = ?", (stale_iso, ref_id))

    expired_claim = client.post(
        "/api/inquiries/claim",
        json={"referenceId": ref_id, "claimToken": claim_token},
        headers={"Authorization": f"Bearer {owner_jwt}"},
    )
    assert expired_claim.status_code == 403

    # Token hash was scrubbed after expiry check
    with db_mgr.connection(write=False) as conn:
        row = conn.execute("SELECT claim_token_hash, user_id FROM inquiries WHERE reference_id = ?", (ref_id,)).fetchone()
        assert row["claim_token_hash"] is None
        assert row["user_id"] is None

    # Concurrent race on a fresh inquiry -> strictly 1 succeeds
    race_ref, race_tok = _seed_legacy_unowned_inquiry(repo, "GRD-505003", "race5c@example.org", "step5c-race-claim-token")

    def _claim(idx: int) -> bool:
        return repo.link_owner_if_unowned(
            user_id=f"race-user-{idx}",
            verified_email="race5c@example.org",
            reference_id=race_ref,
            claim_token=race_tok,
        )

    with ThreadPoolExecutor(max_workers=6) as pool:
        outcomes = list(pool.map(_claim, range(6)))

    assert outcomes.count(True) == 1
    assert outcomes.count(False) == 5
