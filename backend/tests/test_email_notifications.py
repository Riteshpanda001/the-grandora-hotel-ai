"""
Regression tests for Server-Side SMTP Email Notification Service and Inquiry Notifications:
- Sends both management alert and guest acknowledgement on new inquiries when SMTP is configured
- Non-blocking exception handling ensures inquiries remain stored even if SMTP fails
- Sends guest status-update notifications ONLY on actual status transitions (ignores notes-only edits)
- Deduplicates identical status transition notifications
- Sanitizes CR/LF header injection attempts and hides internal admin notes/staff assignments
All tests use isolated temporary SQLite databases and mocked SMTP transports.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.database import DatabaseManager
from app.db.inquiry_repo import InquiryRepository
from app.main import app
from app.services.email_service import EmailService


_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()
_TEST_KID = "email-test-ec-kid"
_ISSUER = "https://email-test.supabase.co/auth/v1"


def _mint_admin_jwt(sub: str = "admin-email-test", email: str = "admin@grandora.test") -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": _ISSUER,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=30)).timestamp()),
        "app_metadata": {"role": "admin", "email_verified": True},
    }
    return jwt.encode(payload, _PRIVATE_KEY, algorithm="ES256", headers={"kid": _TEST_KID})


@pytest.fixture()
def isolated_email_env(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "isolated_email_test.db"
    db_mgr = DatabaseManager(db_path=db_file)
    repo = InquiryRepository(db_manager=db_mgr)

    settings = get_settings()
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://email-test.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_ISSUER", _ISSUER)
    monkeypatch.setattr(settings, "SUPABASE_JWT_AUDIENCE", "authenticated")
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(settings, "REQUIRE_API_KEY", False)
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.grandora.test")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "concierge@grandora.test")
    monkeypatch.setattr(settings, "SMTP_ADMIN_EMAIL", "frontdesk@grandora.test")
    monkeypatch.setattr(settings, "SMTP_USER", "")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "")
    monkeypatch.setattr(settings, "SMTP_USE_TLS", False)

    email_service = EmailService()
    sent_messages = []

    def fake_send_sync(to_email: str, subject: str, body: str) -> None:
        sent_messages.append({"to": to_email, "subject": subject, "body": body})

    monkeypatch.setattr(email_service, "_send_sync", fake_send_sync)

    with (
        patch("app.api.inquiries.get_inquiry_repository", return_value=repo),
        patch("app.api.inquiries.get_email_service", return_value=email_service),
        patch("app.core.auth._resolve_signing_key_with_rotation", return_value=_PUBLIC_KEY),
    ):
        yield TestClient(app), repo, email_service, sent_messages


def test_inquiry_submission_sends_admin_and_guest_notifications_without_duplicate(isolated_email_env):
    client, _repo, _svc, sent = isolated_email_env
    check_in = (datetime.now(timezone.utc) + timedelta(days=15)).strftime("%Y-%m-%d")
    check_out = (datetime.now(timezone.utc) + timedelta(days=17)).strftime("%Y-%m-%d")

    payload = {
        "fullName": "Priya Verma",
        "email": "priya.verma@example.org",
        "phone": "+91 98765 11111",
        "checkInDate": check_in,
        "checkOutDate": check_out,
        "guests": 2,
        "roomId": "deluxe-room",
        "inquiryType": "Reservation Inquiry",
        "message": "Late evening arrival",
    }

    res1 = client.post("/api/inquiries", json=payload)
    assert res1.status_code == 201
    ref_id = res1.json()["referenceId"]

    # Should send both management alert and guest acknowledgement
    assert len(sent) == 2
    recipients = {msg["to"] for msg in sent}
    assert recipients == {"frontdesk@grandora.test", "priya.verma@example.org"}
    guest_mail = next(msg for msg in sent if msg["to"] == "priya.verma@example.org")
    assert ref_id in guest_mail["subject"]
    assert "does not constitute a confirmed room reservation" in guest_mail["body"]

    # Immediate accidental duplicate submission must not dispatch duplicate notifications
    res2 = client.post("/api/inquiries", json=payload)
    assert res2.status_code == 201
    assert res2.json()["referenceId"] == ref_id
    assert len(sent) == 2


def test_status_update_notifies_guest_only_on_status_change_and_redacts_internal_notes(isolated_email_env):
    client, _repo, _svc, sent = isolated_email_env
    check_in = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
    check_out = (datetime.now(timezone.utc) + timedelta(days=22)).strftime("%Y-%m-%d")

    create_res = client.post(
        "/api/inquiries",
        json={
            "fullName": "Rohan Das",
            "email": "rohan.das@example.org",
            "phone": "+91 98765 22222",
            "checkInDate": check_in,
            "checkOutDate": check_out,
            "guests": 2,
            "roomId": "premium-room",
            "inquiryType": "Reservation Inquiry",
            "message": "Airport pickup inquiry",
        },
    )
    assert create_res.status_code == 201
    ref_id = create_res.json()["referenceId"]
    sent.clear()

    admin_headers = {"Authorization": f"Bearer {_mint_admin_jwt()}"}

    # Internal notes-only update must NOT notify guest
    notes_res = client.patch(
        f"/api/inquiries/{ref_id}",
        headers=admin_headers,
        json={"adminNotes": "VIP check - private desk note", "assignedStaff": "Desk-2"},
    )
    assert notes_res.status_code == 200
    assert len(sent) == 0

    # Repeating current status ("Pending Confirmation") must NOT notify guest
    same_status_res = client.patch(
        f"/api/inquiries/{ref_id}",
        headers=admin_headers,
        json={"status": "Pending Confirmation"},
    )
    assert same_status_res.status_code == 200
    assert len(sent) == 0

    # Genuine transition Pending Confirmation -> Contacted MUST notify guest without exposing internal notes
    contacted_res = client.patch(
        f"/api/inquiries/{ref_id}",
        headers=admin_headers,
        json={"status": "Contacted", "adminNotes": "Called guest secretly"},
    )
    assert contacted_res.status_code == 200
    assert len(sent) == 1
    assert sent[0]["to"] == "rohan.das@example.org"
    assert "Contacted" in sent[0]["subject"]
    assert "Pending Confirmation" in sent[0]["body"]
    assert "Called guest secretly" not in sent[0]["body"]
    assert "Desk-2" not in sent[0]["body"]


def test_smtp_failure_preserves_inquiry_and_sanitizes_headers(isolated_email_env, monkeypatch):
    client, repo, svc, _sent = isolated_email_env

    # Force low-level SMTP failure to confirm non-blocking preservation
    with patch("app.services.email_service.smtplib.SMTP", side_effect=OSError("SMTP unreachable")):
        monkeypatch.setattr(svc, "_send_sync", EmailService._send_sync.__get__(svc, EmailService))
        res = client.post(
            "/api/inquiries",
            json={
                "fullName": "Neha Kapoor",
                "email": "neha.kapoor@example.org",
                "phone": "+91 98765 33333",
                "checkInDate": (datetime.now(timezone.utc) + timedelta(days=25)).strftime("%Y-%m-%d"),
                "checkOutDate": (datetime.now(timezone.utc) + timedelta(days=27)).strftime("%Y-%m-%d"),
                "guests": 2,
                "roomId": "family-room",
                "inquiryType": "Reservation Inquiry",
                "message": "Extra towels requested",
            },
        )
        assert res.status_code == 201
        ref_id = res.json()["referenceId"]
        stored = repo.get_by_reference(ref_id)
        assert stored is not None
        assert stored["referenceId"] == ref_id

    # Verify CRLF injection is stripped from Subject header construction
    captured = {}

    class DummySMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def send_message(self, msg):
            captured["subject"] = msg["Subject"]
            captured["to"] = msg["To"]

    with patch("app.services.email_service.smtplib.SMTP", DummySMTP):
        svc._send_sync(
            "guest@example.org",
            "Subject Line\r\nBcc: attacker@evil.test",
            "Safe body",
        )
    assert "\r" not in captured["subject"]
    assert "\n" not in captured["subject"]
    assert captured["to"] == "guest@example.org"


def test_durable_dedup_survives_restart_and_concurrent_updates_send_once(isolated_email_env, tmp_path):
    client, repo, svc, sent = isolated_email_env
    check_in = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%d")
    check_out = (datetime.now(timezone.utc) + timedelta(days=32)).strftime("%Y-%m-%d")

    create_res = client.post(
        "/api/inquiries",
        json={
            "fullName": "Asha Iyer",
            "email": "asha.iyer@example.org",
            "phone": "+91 98765 44444",
            "checkInDate": check_in,
            "checkOutDate": check_out,
            "guests": 2,
            "roomId": "executive-suite",
            "inquiryType": "Reservation Inquiry",
            "message": "Restart and concurrency dedup test",
        },
    )
    assert create_res.status_code == 201
    ref_id = create_res.json()["referenceId"]
    record = repo.get_by_reference(ref_id)
    assert len(sent) == 2

    # Simulate application restart: fresh EmailService instance against same SQLite DB must not re-send logged notifications
    import asyncio
    restarted_sent = []
    fresh_svc = EmailService(db_manager=repo.db)
    fresh_svc._send_sync = lambda to_email, subject, body: restarted_sent.append(to_email)
    did_send_after_restart = asyncio.run(fresh_svc.notify_inquiry_logged(record, db_manager=repo.db))
    assert did_send_after_restart is False
    assert restarted_sent == []

    # Concurrent PATCH updates to 'Confirmed' must send exactly ONE status-change notification
    sent.clear()
    admin_headers = {"Authorization": f"Bearer {_mint_admin_jwt()}"}

    def run_patch(_idx):
        return client.patch(
            f"/api/inquiries/{ref_id}",
            headers=admin_headers,
            json={"status": "Confirmed"},
        )

    with ThreadPoolExecutor(max_workers=6) as pool:
        responses = list(pool.map(run_patch, range(6)))

    assert all(r.status_code == 200 for r in responses)
    assert len(sent) == 1
    assert sent[0]["to"] == "asha.iyer@example.org"
    assert "Confirmed" in sent[0]["subject"]

    # Port 465 uses SMTP_SSL
    ssl_calls = []

    class DummySSL:
        def __init__(self, host, port, timeout=10):
            ssl_calls.append((host, port, timeout))

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def send_message(self, _msg):
            pass

    svc.settings.SMTP_PORT = 465
    with patch("app.services.email_service.smtplib.SMTP_SSL", DummySSL):
        EmailService._send_sync(svc, "guest@example.org", "SSL Subject", "SSL Body")
    assert ssl_calls == [("smtp.grandora.test", 465, 10)]
