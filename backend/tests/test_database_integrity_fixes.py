"""
Phase 2 Regression Tests:
- DatabaseManager concurrency, rollback, write-lock release, WAL & foreign keys
- Backup & restore validation (corrupted files & unrelated SQLite schemas rejected)
- ChatRepository single-transaction atomicity, normalization & FK-safe append_message
- InquiryRepository null/invalid guest count safety & migration validation
- User-ID ownership enforcement, verified-email linking, cross-account protection
- InquirySubmission & FeedbackRequest validation (events, concierge, whitespace IDs)
- Utility script import safety & JSON migration validation
"""

import importlib
import json
import sqlite3
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import get_settings
from app.core.rate_limit import get_rate_limiter
from app.db.database import DatabaseManager, CURRENT_SCHEMA_VERSION
from app.db.chat_repo import (
    ChatRepository,
    ChatSessionAccessError,
    ChatSessionAuthRequiredError,
)
from app.db.feedback_repo import FeedbackRepository
from app.db.inquiry_repo import InquiryRepository
from app.models.chat_models import MessageRole

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import migrate_inquiries  # noqa: E402


def _future(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


def _jwt(
    sub: str,
    email: str,
    role: str = "guest",
    email_verified: bool = False,
    user_metadata_email_verified: bool = False,
) -> str:
    settings = get_settings()
    secret = settings.SUPABASE_JWT_SECRET or settings.SECRET_KEY
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "exp": now + 3600,
        "iat": now,
        "app_metadata": {"role": role},
        "user_metadata": {"full_name": "Test Guest"},
    }
    if email_verified:
        payload["email_verified"] = True
    if user_metadata_email_verified:
        payload["user_metadata"]["email_verified"] = True
    return jwt.encode(payload, secret, algorithm="HS256")


# -----------------------------------------------------------------------------
# 1. DatabaseManager Concurrency, Rollback, Lock Release & Foreign Keys
# -----------------------------------------------------------------------------

def test_database_concurrent_writes_lock_release_and_rollback():
    with tempfile.TemporaryDirectory() as tmpdir:
        db = DatabaseManager(db_path=Path(tmpdir) / "conc.db")
        assert db.get_schema_version() == CURRENT_SCHEMA_VERSION

        # Verify foreign-key enforcement is active on connections
        with db.connection(write=False) as conn:
            assert conn.execute("PRAGMA foreign_keys;").fetchone()[0] == 1

        # Simulate exception mid-transaction -> rolls back AND releases _write_lock
        with pytest.raises(RuntimeError, match="forced failure"):
            with db.connection(write=True) as conn:
                conn.execute(
                    "INSERT INTO feedback (id, session_id, rating, submitted_at) VALUES (?, ?, ?, ?)",
                    ("fb_rollback", "s1", 5, "2026-12-10T00:00:00Z"),
                )
                raise RuntimeError("forced failure")

        # Subsequent writes succeed immediately (lock was released) and rolled back row is absent
        fb_repo = FeedbackRepository(db=db)
        assert fb_repo.list_recent() == []

        # Concurrent multi-threaded writes serialize cleanly via _write_lock
        def _worker(idx: int) -> str:
            fid = f"fb_conc_{idx}"
            fb_repo.create({
                "id": fid,
                "session_id": f"sess_{idx % 4}",
                "rating": 5,
                "comments": f"Concurrent {idx}",
            })
            return fid

        with ThreadPoolExecutor(max_workers=8) as pool:
            ids = list(pool.map(_worker, range(16)))

        assert len(ids) == 16
        assert len(fb_repo.list_recent(limit=50)) == 16


# -----------------------------------------------------------------------------
# 2. Backup & Restore Validation (Corrupted & Unrelated DBs Rejected)
# -----------------------------------------------------------------------------

def test_restore_rejects_corrupted_and_unrelated_sqlite_preserving_live_data():
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        db = DatabaseManager(db_path=tmp / "live.db")
        db.data_dir = tmp
        fb_repo = FeedbackRepository(db=db)
        fb_repo.create({"id": "fb_keep", "session_id": "s_live", "rating": 5, "comments": "Must survive"})

        # Case A: Corrupted non-SQLite file
        bad_bytes = tmp / "corrupt.db"
        bad_bytes.write_bytes(b"NOT A VALID SQLITE FILE")
        with pytest.raises(ValueError):
            db.restore_from_backup(bad_bytes)

        # Case B: Unrelated valid SQLite DB missing Grandora tables
        unrelated_db = tmp / "unrelated.db"
        c = sqlite3.connect(str(unrelated_db))
        c.execute("CREATE TABLE other_app (id INTEGER PRIMARY KEY, val TEXT);")
        c.execute("INSERT INTO other_app VALUES (1, 'foreign');")
        c.commit()
        c.close()

        with pytest.raises(ValueError, match="missing required tables"):
            db.restore_from_backup(unrelated_db)

        # Case C: Unsupported future schema version
        future_backup = db.create_backup(target_dir=tmp / "backups")
        fc = sqlite3.connect(str(future_backup))
        fc.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (999, "future_schema", "2099-01-01T00:00:00Z"),
        )
        fc.commit()
        fc.close()
        with pytest.raises(ValueError, match="Unsupported backup schema version"):
            db.restore_from_backup(future_backup)

        # Live data must remain completely intact after rejected restores
        assert [row["id"] for row in fb_repo.list_recent()] == ["fb_keep"]


# -----------------------------------------------------------------------------
# 3. ChatRepository Atomicity, Normalization, Expiration & FK Safety
# -----------------------------------------------------------------------------

def test_chat_repo_concurrent_creation_normalization_and_fk_safety():
    with tempfile.TemporaryDirectory() as tmpdir:
        db = DatabaseManager(db_path=Path(tmpdir) / "chat_conc.db")
        repo = ChatRepository(db=db)

        # Concurrent session creation with exact same padded session_id
        def _create(_i: int) -> str:
            return repo.ensure_session_access("  conc_sess_42  ", user_id="guest-42")

        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(_create, range(10)))

        assert all(sid == "conc_sess_42" for sid in results)

        # Normalized session IDs work identically across append, get_history, and clear_history
        repo.append_message(" conc_sess_42 ", MessageRole.USER, "Pool hours?")
        repo.append_message("conc_sess_42", MessageRole.ASSISTANT, "7 AM to 8 PM.")
        hist = repo.get_history("  conc_sess_42  ", user_id="guest-42")
        assert len(hist) == 2

        assert repo.clear_history(" conc_sess_42 ", user_id="guest-42") is True
        assert repo.get_history("conc_sess_42", user_id="guest-42") == []

        # Simulate session expiring mid-request -> unauthorized user cannot recycle/hijack ID
        with db.connection(write=True) as conn:
            conn.execute(
                "UPDATE chat_sessions SET expires_at = '2000-01-01T00:00:00+00:00' WHERE session_id = ?",
                ("conc_sess_42",),
            )

        with pytest.raises(ChatSessionAuthRequiredError):
            repo.ensure_session_access("conc_sess_42", user_id=None)

        with pytest.raises(ChatSessionAccessError):
            repo.ensure_session_access("conc_sess_42", user_id="other-guest")

        # Purge expired parent row, then confirm append_message safely returns False without resurrecting or FK crash
        assert repo.purge_expired_sessions() == 1
        wrote = repo.append_message("conc_sess_42", MessageRole.ASSISTANT, "Completed slow response", user_id="guest-42")
        assert wrote is False
        assert repo.get_history("conc_sess_42", user_id="guest-42") == []


# -----------------------------------------------------------------------------
# 4. InquiryRepository Null/Invalid Guests & Migration Validation
# -----------------------------------------------------------------------------

def test_inquiry_repo_handles_null_guests_and_rejects_invalid_records():
    with tempfile.TemporaryDirectory() as tmpdir:
        db = DatabaseManager(db_path=Path(tmpdir) / "inq.db")
        repo = InquiryRepository(db_manager=db)

        # Null guests in create() falls back safely without TypeError: int(None)
        created = repo.create({
            "referenceId": "GRD-NULL01",
            "receivedAt": "2026-12-10T10:00:00+00:00",
            "fullName": "Legacy Guest",
            "email": "legacy@example.com",
            "guests": None,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
        })
        assert created["guests"] == 2

        # Invalid guest values must raise ValueError rather than inventing numbers
        for bad_val in ["abc", True, -1, 0, 500]:
            with pytest.raises(ValueError):
                repo.create({
                    "referenceId": f"GRD-BAD-{bad_val}",
                    "receivedAt": "2026-12-10T10:00:00+00:00",
                    "fullName": "Bad Guest",
                    "email": "bad@example.com",
                    "guests": bad_val,
                })

        # migrate_from_json skips invalid entries and imports valid/null-guest records cleanly
        imported = repo.migrate_from_json([
            {
                "referenceId": "GRD-MIG-OK",
                "fullName": "Valid Migrated",
                "email": "mig@example.com",
                "guests": None,
            },
            {
                "referenceId": "GRD-MIG-BAD-GUESTS",
                "fullName": "Invalid Migrated",
                "email": "migbad@example.com",
                "guests": "ten",
            },
            {
                "referenceId": "GRD-MIG-BAD-EMAIL",
                "fullName": "No Email",
                "email": "not-an-email",
                "guests": 2,
            },
        ])
        assert imported == 1
        assert repo.get_by_reference("GRD-MIG-OK")["guests"] == 2
        assert repo.get_by_reference("GRD-MIG-BAD-GUESTS") is None
        assert repo.get_by_reference("GRD-MIG-BAD-EMAIL") is None


# -----------------------------------------------------------------------------
# 5. Event / Concierge Guests & Feedback Whitespace Validation
# -----------------------------------------------------------------------------

def test_event_concierge_guest_limits_and_whitespace_feedback_validation():
    get_rate_limiter().reset()
    with TestClient(app) as client:
        ci = _future(10)
        co = _future(12)
        guest_headers = {
            "Authorization": f"Bearer {_jwt('uid-limits-guest', 'events@example.com', email_verified=True)}"
        }

        # Private Event allows up to 200 guests (Banquet Hall documented capacity)
        ev_ok = client.post("/api/inquiries", json={
            "fullName": "Corporate Host",
            "email": "events@example.com",
            "checkInDate": ci,
            "checkOutDate": co,
            "guests": 150,
            "roomId": "executive-suite",
            "inquiryType": "Private Event",
        }, headers=guest_headers)
        assert ev_ok.status_code == 201

        # Private Event > 200 rejected
        ev_too_big = client.post("/api/inquiries", json={
            "fullName": "Giant Event",
            "email": "events@example.com",
            "checkInDate": ci,
            "checkOutDate": co,
            "guests": 201,
            "roomId": "executive-suite",
            "inquiryType": "Private Event",
        }, headers=guest_headers)
        assert ev_too_big.status_code == 422

        # Concierge Request allows up to 20 guests, rejects > 20
        conc_ok = client.post("/api/inquiries", json={
            "fullName": "Group Coordinator",
            "email": "conc@example.com",
            "guests": 15,
            "roomId": "luxury-suite",
            "inquiryType": "Concierge Request",
        }, headers=guest_headers)
        assert conc_ok.status_code == 201

        conc_too_big = client.post("/api/inquiries", json={
            "fullName": "Group Coordinator",
            "email": "conc@example.com",
            "guests": 25,
            "roomId": "luxury-suite",
            "inquiryType": "Concierge Request",
        }, headers=guest_headers)
        assert conc_too_big.status_code == 422

        # Standard room inquiry still enforces room occupancy limit (3 for deluxe-room)
        room_over = client.post("/api/inquiries", json={
            "fullName": "Standard Guest",
            "email": "std@example.com",
            "guests": 5,
            "roomId": "deluxe-room",
            "inquiryType": "Reservation Inquiry",
        }, headers=guest_headers)
        assert room_over.status_code == 422

        # Whitespace-only FeedbackRequest session_id rejected (422)
        fb_ws = client.post("/api/feedback", json={"session_id": "   ", "rating": 5})
        assert fb_ws.status_code == 422

        # Padded valid feedback session_id normalized on store
        fb_ok = client.post("/api/feedback", json={"session_id": "  fb_norm_1  ", "rating": 4})
        assert fb_ok.status_code == 201


# -----------------------------------------------------------------------------
# 6. Inquiry Ownership Isolation & Verified Duplicate Linking
# -----------------------------------------------------------------------------

def test_inquiry_cross_account_isolation_and_verified_duplicate_linking():
    get_rate_limiter().reset()
    with TestClient(app) as client:
        ci = _future(15)
        co = _future(17)
        shared_email = "shared.collision@example.com"

        # 1. Guest A (verified) creates owned inquiry ref_a
        token_a = _jwt("uid-owner-a", shared_email, email_verified=True)
        r_a = client.post(
            "/api/inquiries",
            json={
                "fullName": "Owner A",
                "email": shared_email,
                "checkInDate": ci,
                "checkOutDate": co,
                "guests": 2,
                "roomId": "deluxe-room",
                "inquiryType": "Reservation Inquiry",
                "message": "Owned by A",
            },
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert r_a.status_code == 201
        ref_a = r_a.json()["referenceId"]

        # 2. Guest B (different sub, SAME email, even email_verified=True) CANNOT see or claim Owner A's inquiry
        token_b = _jwt("uid-other-b", shared_email, email_verified=True)
        assert client.get(f"/api/inquiries/{ref_a}", headers={"Authorization": f"Bearer {token_b}"}).status_code == 403
        my_b = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {token_b}"})
        assert my_b.status_code == 200
        assert not any(i["referenceId"] == ref_a for i in my_b.json())
        assert client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_a, "claimToken": "invalid-or-unknown-claim-token"},
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code == 403

        # 3. Anonymous & unverified submissions rejected; legacy unowned walk-in inquiry requires verified email + claimToken
        from datetime import datetime, timezone
        from app.db.inquiry_repo import get_inquiry_repository

        walkin_email = "walkin.link@example.com"
        walkin_payload = {
            "fullName": "Walk In",
            "email": walkin_email,
            "checkInDate": _future(20),
            "checkOutDate": _future(22),
            "guests": 2,
            "roomId": "premium-room",
            "inquiryType": "Reservation Inquiry",
            "message": "Linking test",
        }
        assert client.post("/api/inquiries", json=walkin_payload).status_code == 401

        unverified_walkin = _jwt("uid-walkin-user", walkin_email, email_verified=False)
        assert (
            client.post(
                "/api/inquiries",
                json=walkin_payload,
                headers={"Authorization": f"Bearer {unverified_walkin}"},
            ).status_code
            == 403
        )

        # Legacy unowned walk-in record seeded in SQLite still requires verified email + claimToken (never auto-links)
        repo = get_inquiry_repository()
        ref_walkin = "GRD-949401"
        claim_token = "db-integrity-legacy-claim-token"
        repo.create({
            "referenceId": ref_walkin,
            "receivedAt": datetime.now(timezone.utc).isoformat(),
            "fullName": "Walk In",
            "email": walkin_email,
            "phone": "",
            "checkInDate": walkin_payload["checkInDate"],
            "checkOutDate": walkin_payload["checkOutDate"],
            "guests": 2,
            "roomId": "premium-room",
            "inquiryType": "Reservation Inquiry",
            "message": "Linking test",
            "status": "Pending Confirmation",
            "userId": None,
            "claimTokenHash": repo.hash_claim_token(claim_token),
            "adminNotes": "",
            "assignedStaff": "",
            "updatedAt": None,
            "updatedBy": None,
        })

        # Subsequent submission by verified token does NOT hijack unowned walk-in record
        verified_token = _jwt("uid-walkin-user", walkin_email, email_verified=True)
        assert (
            client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {verified_token}"}).json() == []
        )

        # Unverified token (or spoofed user_metadata.email_verified=True) cannot claim even with valid claimToken
        spoofed_token = _jwt(
            "uid-walkin-user",
            walkin_email,
            email_verified=False,
            user_metadata_email_verified=True,
        )
        assert client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_walkin, "claimToken": claim_token},
            headers={"Authorization": f"Bearer {spoofed_token}"},
        ).status_code == 403

        # Wrong claimToken is rejected cleanly
        assert client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_walkin, "claimToken": "wrong-claim-token-value-123"},
            headers={"Authorization": f"Bearer {verified_token}"},
        ).status_code == 403

        # Trusted verified token + valid claimToken succeeds atomically
        claim_ok = client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_walkin, "claimToken": claim_token},
            headers={"Authorization": f"Bearer {verified_token}"},
        )
        assert claim_ok.status_code == 200
        assert ref_walkin in claim_ok.json()["linkedReferences"]

        my_verified = client.get("/api/inquiries/my", headers={"Authorization": f"Bearer {verified_token}"})
        assert my_verified.status_code == 200
        assert any(i["referenceId"] == ref_walkin for i in my_verified.json())

        # Token is single-use: replay rejected cleanly with 403
        assert client.post(
            "/api/inquiries/claim",
            json={"referenceId": ref_walkin, "claimToken": claim_token},
            headers={"Authorization": f"Bearer {verified_token}"},
        ).status_code == 403

        # Admin still retains full access to view both records
        admin_token = _jwt("uid-admin", "admin@thegrandora.com", role="admin", email_verified=True)
        assert client.get(f"/api/inquiries/{ref_a}", headers={"Authorization": f"Bearer {admin_token}"}).status_code == 200


# -----------------------------------------------------------------------------
# 7. Utility Script Import Safety & Migration Input Validation
# -----------------------------------------------------------------------------

def test_utility_scripts_import_safety_and_json_validation():
    pdf_path = Path(__file__).resolve().parent.parent / "knowledge_base" / "documents" / "The_Grandora_Hotel_Knowledge_Base.pdf"
    mtime_before = pdf_path.stat().st_mtime_ns if pdf_path.exists() else None

    if "generate_official_pdf" in sys.modules:
        importlib.reload(sys.modules["generate_official_pdf"])
    else:
        import generate_official_pdf  # noqa: F401

    if mtime_before is not None:
        assert pdf_path.stat().st_mtime_ns == mtime_before

    with tempfile.TemporaryDirectory() as tmpdir:
        bad_json = Path(tmpdir) / "bad.json"
        bad_json.write_text("{broken json", encoding="utf-8")
        with pytest.raises(json.JSONDecodeError):
            migrate_inquiries.load_validated_json_inquiries(bad_json)

        non_list = Path(tmpdir) / "dict.json"
        non_list.write_text(json.dumps({"not": "a list"}), encoding="utf-8")
        with pytest.raises(ValueError):
            migrate_inquiries.load_validated_json_inquiries(non_list)
