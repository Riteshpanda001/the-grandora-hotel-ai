"""
Step 6B regression tests for Administrator AI Feedback Management & Operations Analytics:
- Strictly enforced RBAC (401 unauthenticated, 403 guest, 200 admin)
- Server-side feedback pagination (`limit`, `offset`, `X-Total-Count`) & filters (`rating`, `dateFrom`, `dateTo`)
- Clearly defined satisfaction percentage & empty-dataset zero-denominator handling
- Privacy redaction on feedback responses (no raw user_id, auth tokens, or full session secrets)
- Complete SQLite-aggregated inquiry & feedback analytics across >1 page of records
- Date range & filter validation (HTTP 422 on invalid dates or inverted ranges)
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
from app.db.feedback_repo import FeedbackRepository
from app.db.inquiry_repo import InquiryRepository
from app.main import app


_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()
_TEST_KID = "step6b-ec-kid"
_ISSUER = "https://step6b-test.supabase.co/auth/v1"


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
def isolated_step6b_env(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "isolated_step6b.db"
    db_mgr = DatabaseManager(db_path=db_file)
    inquiry_repo = InquiryRepository(db_manager=db_mgr)
    feedback_repo = FeedbackRepository(db=db_mgr)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step6b-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)

    # Seed 14 inquiries (> 1 frontend page of 10) across statuses, rooms, types, and days
    rooms = ["deluxe-room", "standard-room", "grand-suite", "event-venue"]
    types = ["Reservation Inquiry", "Private Event", "Concierge Request"]
    statuses = ["Pending Confirmation", "Contacted", "Confirmed", "Archived"]
    for idx in range(14):
        day = 1 + (idx % 5)
        inquiry_repo.create(
            {
                "referenceId": f"GRD-6B{idx:03d}",
                "receivedAt": f"2026-12-{day:02d}T10:30:00+00:00",
                "fullName": f"Analytics Guest {idx:02d}",
                "email": f"analytics{idx}@example.org",
                "phone": f"+91 98765 11{idx:03d}",
                "checkInDate": f"2027-03-{10 + idx:02d}",
                "checkOutDate": f"2027-03-{12 + idx:02d}",
                "guests": 2,
                "roomId": rooms[idx % len(rooms)],
                "inquiryType": types[idx % len(types)],
                "message": f"Analytics note {idx}",
                "status": statuses[idx % len(statuses)],
            }
        )

    # Seed 14 feedback records: 8 positive (5/4), 2 neutral (3), 4 negative (1/2)
    ratings_sequence = [5, 5, 4, 1, 5, 2, 3, 5, 4, 1, 5, 3, 2, 5]
    for idx, rating in enumerate(ratings_sequence):
        day = 1 + (idx % 4)
        feedback_repo.create(
            {
                "id": f"fb-step6b-{idx:02d}",
                "session_id": f"secret_chat_session_token_{idx:02d}_xyz",
                "message_id": f"msg-turn-{idx:02d}-internal",
                "rating": rating,
                "comments": f"Feedback comment #{idx}" if idx % 2 == 0 else "",
                "user_id": "private-guest-uuid-9999" if idx % 3 == 0 else None,
                "submitted_at": f"2026-12-{day:02d}T14:00:00+00:00",
            }
        )

    with (
        patch("app.api.inquiries.get_inquiry_repository", return_value=inquiry_repo),
        patch("app.api.feedback.get_feedback_repository", return_value=feedback_repo),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        yield TestClient(app), inquiry_repo, feedback_repo


def test_step6b_rbac_enforced_for_feedback_and_analytics(isolated_step6b_env):
    client, _inq, _fb = isolated_step6b_env
    guest_headers = {"Authorization": f"Bearer {_mint_jwt('guest-1', 'guest@grandora.test', role='guest')}"}

    for endpoint in ("/api/feedback", "/api/feedback/summary", "/api/inquiries/analytics"):
        assert client.get(endpoint).status_code == 401
        assert client.get(endpoint, headers=guest_headers).status_code == 403


def test_feedback_pagination_filters_satisfaction_and_privacy(isolated_step6b_env):
    client, _inq, _fb = isolated_step6b_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-1', 'admin@grandora.test', role='admin')}"}

    # Server-side pagination preserves total count header
    page1 = client.get("/api/feedback?limit=5&offset=0", headers=admin_headers)
    assert page1.status_code == 200
    assert page1.headers.get("X-Total-Count") == "14"
    page1_rows = page1.json()
    assert len(page1_rows) == 5

    # Privacy check: never leak raw Supabase user_id or full session secrets
    serialized = str(page1_rows)
    assert "private-guest-uuid-9999" not in serialized
    assert "secret_chat_session_token_" not in serialized
    assert all("user_id" not in row for row in page1_rows)
    assert all("session_id" not in row for row in page1_rows)

    page3 = client.get("/api/feedback?limit=5&offset=10", headers=admin_headers)
    assert page3.status_code == 200
    assert page3.headers.get("X-Total-Count") == "14"
    assert len(page3.json()) == 4

    # Positive / negative / neutral / star filters
    neg_res = client.get("/api/feedback?rating=negative&limit=20", headers=admin_headers)
    assert neg_res.status_code == 200
    assert neg_res.headers.get("X-Total-Count") == "4"
    assert all(row["rating"] <= 2 for row in neg_res.json())

    neu_res = client.get("/api/feedback?rating=neutral", headers=admin_headers)
    assert neu_res.status_code == 200
    assert neu_res.headers.get("X-Total-Count") == "2"

    # Summary checks across ALL 14 rows: 8 positive, 2 neutral, 4 negative => 8/14 = 57.1%
    summary_res = client.get("/api/feedback/summary", headers=admin_headers)
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["total"] == 14
    assert summary["positive"] == 8
    assert summary["neutral"] == 2
    assert summary["negative"] == 4
    assert summary["satisfactionPercentage"] == 57.1
    assert sum(b["count"] for b in summary["ratingDistribution"]) == 14
    assert len(summary["dailyTrends"]) == 4

    # Date filter consistency
    dated_summary = client.get(
        "/api/feedback/summary?dateFrom=2026-12-01&dateTo=2026-12-02",
        headers=admin_headers,
    )
    assert dated_summary.status_code == 200
    assert dated_summary.json()["total"] == 8

    # Invalid filter & date validation -> HTTP 422
    assert client.get("/api/feedback?rating=bogus", headers=admin_headers).status_code == 422
    assert client.get("/api/feedback?dateFrom=12-01-2026", headers=admin_headers).status_code == 422
    assert (
        client.get(
            "/api/feedback/summary?dateFrom=2026-12-10&dateTo=2026-12-05",
            headers=admin_headers,
        ).status_code
        == 422
    )


def test_global_inquiry_analytics_not_truncated_by_pagination(isolated_step6b_env):
    client, _inq, _fb = isolated_step6b_env
    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-1', 'admin@grandora.test', role='admin')}"}

    analytics_res = client.get("/api/inquiries/analytics", headers=admin_headers)
    assert analytics_res.status_code == 200
    data = analytics_res.json()

    assert data["totalInquiries"] == 14
    assert sum(b["count"] for b in data["statusDistribution"]) == 14
    assert sum(b["count"] for b in data["roomDistribution"]) == 14
    assert sum(b["count"] for b in data["inquiryTypeDistribution"]) == 14
    assert sum(d["total"] for d in data["dailyTrends"]) == 14

    # Scoped date filter
    scoped = client.get(
        "/api/inquiries/analytics?dateFrom=2026-12-01&dateTo=2026-12-02",
        headers=admin_headers,
    )
    assert scoped.status_code == 200
    assert scoped.json()["totalInquiries"] == 6

    # Inverted date range -> 422
    bad_range = client.get(
        "/api/inquiries/analytics?dateFrom=2026-12-15&dateTo=2026-12-01",
        headers=admin_headers,
    )
    assert bad_range.status_code == 422


def test_empty_dataset_zero_denominators_handled_safely(tmp_path: Path, monkeypatch):
    empty_db = DatabaseManager(db_path=tmp_path / "empty_step6b.db")
    empty_inq = InquiryRepository(db_manager=empty_db)
    empty_fb = FeedbackRepository(db=empty_db)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://step6b-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)

    admin_headers = {"Authorization": f"Bearer {_mint_jwt('admin-empty', 'admin@grandora.test', role='admin')}"}

    with (
        patch("app.api.inquiries.get_inquiry_repository", return_value=empty_inq),
        patch("app.api.feedback.get_feedback_repository", return_value=empty_fb),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        client = TestClient(app)
        fb_summary = client.get("/api/feedback/summary", headers=admin_headers)
        assert fb_summary.status_code == 200
        s_json = fb_summary.json()
        assert s_json["total"] == 0
        assert s_json["satisfactionPercentage"] == 0.0
        assert s_json["dailyTrends"] == []

        inq_analytics = client.get("/api/inquiries/analytics", headers=admin_headers)
        assert inq_analytics.status_code == 200
        a_json = inq_analytics.json()
        assert a_json["totalInquiries"] == 0
        assert a_json["dailyTrends"] == []
        assert all(bucket["percentage"] == 0.0 for bucket in a_json["statusDistribution"])
