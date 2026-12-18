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


def _mint_guest_jwt(
    sub: str = "guest-email-test",
    email: str = "guest@example.org",
    email_verified: bool = True,
) -> str:
    now = datetime.now(timezone.utc)
    app_meta: dict = {"role": "guest"}
    if email_verified:
        app_meta["email_verified"] = True
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iss": _ISSUER,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=30)).timestamp()),
        "app_metadata": app_meta,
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

    guest_headers = {
        "Authorization": f"Bearer {_mint_guest_jwt('uid-priya', 'priya.verma@example.org')}"
    }
    res1 = client.post("/api/inquiries", json=payload, headers=guest_headers)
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
    res2 = client.post("/api/inquiries", json=payload, headers=guest_headers)
    assert res2.status_code == 201
    assert res2.json()["referenceId"] == ref_id
    assert len(sent) == 2


def test_status_update_notifies_guest_only_on_status_change_and_redacts_internal_notes(isolated_email_env):
    client, _repo, _svc, sent = isolated_email_env
    check_in = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
    check_out = (datetime.now(timezone.utc) + timedelta(days=22)).strftime("%Y-%m-%d")

    guest_headers = {
        "Authorization": f"Bearer {_mint_guest_jwt('uid-rohan', 'rohan.das@example.org')}"
    }
    create_res = client.post(
        "/api/inquiries",
        headers=guest_headers,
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

    guest_headers = {
        "Authorization": f"Bearer {_mint_guest_jwt('uid-neha', 'neha.kapoor@example.org')}"
    }
    # Force low-level SMTP failure to confirm non-blocking preservation
    with patch("app.services.email_service.smtplib.SMTP", side_effect=OSError("SMTP unreachable")):
        monkeypatch.setattr(svc, "_send_sync", EmailService._send_sync.__get__(svc, EmailService))
        res = client.post(
            "/api/inquiries",
            headers=guest_headers,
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

    guest_headers = {
        "Authorization": f"Bearer {_mint_guest_jwt('uid-asha', 'asha.iyer@example.org')}"
    }
    create_res = client.post(
        "/api/inquiries",
        headers=guest_headers,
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

    # Port 465 uses SMTP_SSL with strict TLS context
    ssl_calls = []

    class DummySSL:
        def __init__(self, host, port, timeout=10, context=None):
            ssl_calls.append((host, port, timeout, context is not None))

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def send_message(self, _msg):
            pass

    svc.settings.SMTP_PORT = 465
    with patch("app.services.email_service.smtplib.SMTP_SSL", DummySSL):
        EmailService._send_sync(svc, "guest@example.org", "SSL Subject", "SSL Body")
    assert ssl_calls == [("smtp.grandora.test", 465, 10, True)]


def test_email_tls_context_plaintext_auth_rejection_html_escaping_and_privacy(isolated_email_env):
    client, repo, svc, sent = isolated_email_env

    # 1. Verify HTML multipart alternative escapes XSS payloads and STARTTLS receives verified SSLContext
    captured_msgs = []
    starttls_contexts = []

    class CapturingSMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self, *, context=None):
            starttls_contexts.append(context)

        def send_message(self, msg):
            captured_msgs.append(msg)

    svc.settings.SMTP_PORT = 587
    svc.settings.SMTP_USE_TLS = True
    with patch("app.services.email_service.smtplib.SMTP", CapturingSMTP):
        EmailService._send_sync(
            svc,
            "guest@example.org",
            "Inquiry <script>alert(1)</script>",
            "Dear <img src=x onerror=alert(1)> Guest,\nRef: GRD-999999",
        )

    assert len(starttls_contexts) == 1 and starttls_contexts[0] is not None
    assert len(captured_msgs) == 1
    html_part = captured_msgs[0].get_body(preferencelist=("html",))
    assert html_part is not None
    rendered_html = html_part.get_content()
    assert "<script>" not in rendered_html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in rendered_html
    assert "&lt;img src=x onerror=alert(1)&gt;" in rendered_html

    # 2. Reject invalid / smuggled recipient addresses
    with pytest.raises(ValueError, match="Invalid recipient or sender"):
        EmailService._send_sync(svc, "guest@example.org, bcc@evil.test", "Hi", "Body")
    with pytest.raises(ValueError, match="Invalid recipient or sender"):
        EmailService._send_sync(svc, "Attacker <guest@example.org>", "Hi", "Body")

    # 3. Refuse plaintext SMTP AUTH when TLS is disabled on port 587
    svc.settings.SMTP_USE_TLS = False
    svc.settings.SMTP_USER = "hotel@example.org"
    svc.settings.SMTP_PASSWORD = "example-test-password"
    with pytest.raises(ValueError, match="Refusing plaintext SMTP authentication"):
        EmailService._send_sync(svc, "guest@example.org", "Hi", "Body")

    # 4. Ensure internal tokens/userId/adminNotes never appear in generated emails
    svc.settings.SMTP_USER = ""
    svc.settings.SMTP_PASSWORD = ""
    sent.clear()
    check_in = (datetime.now(timezone.utc) + timedelta(days=35)).strftime("%Y-%m-%d")
    check_out = (datetime.now(timezone.utc) + timedelta(days=37)).strftime("%Y-%m-%d")
    guest_headers = {
        "Authorization": f"Bearer {_mint_guest_jwt('uid-kavita', 'kavita.rao@example.org')}"
    }
    create_res = client.post(
        "/api/inquiries",
        headers=guest_headers,
        json={
            "fullName": "Kavita Rao",
            "email": "kavita.rao@example.org",
            "phone": "+91 98765 55555",
            "checkInDate": check_in,
            "checkOutDate": check_out,
            "guests": 2,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
            "message": "Early check-in request",
        },
    )
    assert create_res.status_code == 201
    assert create_res.json().get("claimToken") is None
    assert len(sent) == 2
    for msg in sent:
        assert "uid-kavita" not in msg["body"]
        assert "claimTokenHash" not in msg["body"]
        assert "adminNotes" not in msg["body"]


def test_step4b_professional_email_templates_human_formatting_and_empty_notes_fallback(tmp_path):
    """
    Verifies Step 4B email upgrades across all 3 templates using mocked SMTP:
    - Human-readable room category ('Deluxe Room') and date ('21 December 2026')
    - Empty/null notes render cleanly ('No special notes provided') instead of 'Notes: None'
    - Responsive HTML navy/gold layout and strict XSS HTML escaping
    """
    import asyncio
    from app.db.database import DatabaseManager

    db_mgr = DatabaseManager(db_path=tmp_path / "preview_emails.db")
    svc = EmailService(db_manager=db_mgr)
    svc.settings.SMTP_HOST = "smtp.grandora.test"
    svc.settings.SMTP_PORT = 587
    svc.settings.SMTP_USE_TLS = True
    svc.settings.SMTP_FROM_EMAIL = "concierge@grandora.test"
    svc.settings.SMTP_ADMIN_EMAIL = "frontdesk@grandora.test"
    svc.settings.SMTP_USER = ""
    svc.settings.SMTP_PASSWORD = ""

    captured_mime = []

    class PreviewCapturingSMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self, *, context=None):
            pass

        def send_message(self, msg):
            captured_mime.append(msg)

    record = {
        "referenceId": "GRD-990001",
        "fullName": "Ananya <script>alert(1)</script> Sen",
        "email": "ananya@example.org",
        "phone": "+91 98765 00001",
        "inquiryType": "Reservation Inquiry",
        "roomId": "deluxe-room",
        "checkInDate": "2026-12-21",
        "checkOutDate": "2026-12-23",
        "guests": 2,
        "status": "Pending Confirmation",
        "message": None,
    }

    with patch("app.services.email_service.smtplib.SMTP", PreviewCapturingSMTP):
        asyncio.run(svc.notify_inquiry_logged(record, db_manager=db_mgr))
        updated_record = {**record, "status": "Contacted", "updatedAt": "2026-12-17T16:00:00Z"}
        asyncio.run(svc.notify_inquiry_status_updated("Pending Confirmation", updated_record, db_manager=db_mgr))

    assert len(captured_mime) == 3

    for mime_msg in captured_mime:
        text_part = mime_msg.get_body(preferencelist=("plain",))
        html_part = mime_msg.get_body(preferencelist=("html",))
        assert text_part is not None and html_part is not None

        text_body = text_part.get_content()
        html_body = html_part.get_content()

        assert "Deluxe Room" in text_body and "deluxe-room" not in text_body
        assert "21 December 2026" in text_body
        assert "23 December 2026" in text_body
        assert "Notes: None" not in text_body
        assert "<script>" not in html_body
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body
        assert "#1F3A5F" in html_body
        assert "#B08D57" in html_body
        assert "GRD-990001" in html_body
        assert "Deluxe Room" in html_body
        assert "21 December 2026" in html_body

    admin_text = captured_mime[0].get_body(preferencelist=("plain",)).get_content()
    assert "No special notes provided" in admin_text

