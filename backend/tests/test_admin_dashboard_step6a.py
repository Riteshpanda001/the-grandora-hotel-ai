"""
Step 6A regression tests for Administrator Dashboard & Inquiry Management APIs:
- Server-side pagination (`limit`, `offset`, `X-Total-Count`)
- Multi-filter support (`status`, `room`, `inquiryType`, `dateFrom`, `dateTo`, `search`)
- 5-status dashboard statistics (`total`, `pending`, `contacted`, `confirmed`, `archived`)
- Authorized Archive & Restore-from-Archive preserving guest ownership
- Strictly enforced RBAC (401 unauthenticated, 403 guest)
Uses isolated temporary SQLite databases (grandora.db is preserved untouched).
"""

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
_TEST_KID = "step6a-ec-kid"
_ISSUER = "https://step6a-test.supabase.co/auth/v1"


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
def isolated_admin_env(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "isolated_step6a.db"
    db_mgr = DatabaseManager(db_path=db_file)
    repo = InquiryRepository(db_manager=db_mgr)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step6a-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)

    # Seed 15 inquiries spanning all rooms, inquiry types, statuses, and dates
    rooms = ["deluxe-room", "premium-room", "executive-suite", "luxury-suite", "family-room"]
    types = ["Reservation Inquiry", "Rate Confirmation", "Private Event", "Concierge Request"]
    statuses = ["Pending Confirmation", "Contacted", "Confirmed", "Archived"]
    for idx in range(15):
        day = 1 + (idx % 10)
        repo.create(
            {
                "referenceId": f"GRD-600{idx:03d}",
                "receivedAt": f"2026-12-{day:02d}T10:00:00+00:00",
                "fullName": f"Guest Person {idx:02d}",
                "email": f"guest{idx}@example.org",
                "phone": f"+91 98765 00{idx:03d}",
                "checkInDate": f"2027-02-{10 + idx:02d}",
                "checkOutDate": f"2027-02-{12 + idx:02d}",
                "guests": 2,
                "roomId": rooms[idx % len(rooms)],
                "inquiryType": types[idx % len(types)],
                "message": f"Inquiry note {idx}",
                "status": statuses[idx % len(statuses)],
                "userId": "guest-owner-uuid-1" if idx == 0 else None,
            }
        )

    with (
        patch("app.api.inquiries.get_inquiry_repository", return_value=repo),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        yield TestClient(app), repo


def test_admin_pagination_multi_filters_and_stats(isolated_admin_env):
    client, _repo = isolated_admin_env
    admin_jwt = _mint_jwt("admin-uid-1", "admin@grandora.test", role="admin")
    guest_jwt = _mint_jwt("guest-uid-1", "guest@grandora.test", role="guest")

    # Unauthenticated & Guest rejection across admin inquiry endpoints
    assert client.get("/api/inquiries").status_code == 401
    assert client.get("/api/inquiries/stats").status_code == 401
    assert client.get("/api/inquiries", headers={"Authorization": f"Bearer {guest_jwt}"}).status_code == 403
    assert client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {guest_jwt}"}).status_code == 403

    # Stats count check (15 total: indices 0..14 mod 4 -> pending=4, contacted=4, confirmed=4, archived=3)
    stats_res = client.get("/api/inquiries/stats", headers={"Authorization": f"Bearer {admin_jwt}"})
    assert stats_res.status_code == 200
    assert stats_res.json() == {
        "total": 15,
        "pending": 4,
        "contacted": 4,
        "confirmed": 4,
        "archived": 3,
    }

    # Server-side pagination page 1 & page 2 (limit=10)
    p1 = client.get("/api/inquiries?limit=10&offset=0", headers={"Authorization": f"Bearer {admin_jwt}"})
    assert p1.status_code == 200
    assert p1.headers.get("X-Total-Count") == "15"
    assert len(p1.json()) == 10

    p2 = client.get("/api/inquiries?limit=10&offset=10", headers={"Authorization": f"Bearer {admin_jwt}"})
    assert p2.status_code == 200
    assert p2.headers.get("X-Total-Count") == "15"
    assert len(p2.json()) == 5

    # InquiryType filter + Date range filter
    ev_res = client.get(
        "/api/inquiries?inquiryType=Private%20Event&dateFrom=2026-12-01&dateTo=2026-12-07",
        headers={"Authorization": f"Bearer {admin_jwt}"},
    )
    assert ev_res.status_code == 200
    assert len(ev_res.json()) > 0
    assert all(row["inquiryType"] == "Private Event" for row in ev_res.json())

    # Invalid date format rejected with 422
    bad_date = client.get(
        "/api/inquiries?dateFrom=12-01-2026",
        headers={"Authorization": f"Bearer {admin_jwt}"},
    )
    assert bad_date.status_code == 422


def test_admin_archive_and_restore_preserves_ownership(isolated_admin_env):
    client, _repo = isolated_admin_env
    admin_jwt = _mint_jwt("admin-uid-1", "admin@grandora.test", role="admin")
    guest_jwt = _mint_jwt("guest-uid-1", "guest@grandora.test", role="guest")

    # Guest cannot archive or restore -> 403
    deny = client.patch(
        "/api/inquiries/GRD-600000",
        json={"status": "Archived"},
        headers={"Authorization": f"Bearer {guest_jwt}"},
    )
    assert deny.status_code == 403

    # Admin archives owned inquiry GRD-600000 -> userId remains intact
    arch = client.patch(
        "/api/inquiries/GRD-600000",
        json={"status": "Archived", "adminNotes": "Guest postponed"},
        headers={"Authorization": f"Bearer {admin_jwt}"},
    )
    assert arch.status_code == 200
    assert arch.json()["status"] == "Archived"
    assert arch.json()["userId"] == "guest-owner-uuid-1"

    # Admin restores archived inquiry back to Pending Confirmation
    restored = client.patch(
        "/api/inquiries/GRD-600000",
        json={"status": "Pending Confirmation"},
        headers={"Authorization": f"Bearer {admin_jwt}"},
    )
    assert restored.status_code == 200
    assert restored.json()["status"] == "Pending Confirmation"
    assert restored.json()["userId"] == "guest-owner-uuid-1"
