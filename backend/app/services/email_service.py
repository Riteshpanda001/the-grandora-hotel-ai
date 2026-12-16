"""
Optional Server-Side SMTP Email Notification Service for The Grandora Hotel.

Sends non-blocking inquiry notifications (management alerts, guest acknowledgements,
and inquiry status-change notifications) only when SMTP_HOST and sender details are
configured in backend/.env.
Uses durable SQLite dispatch keys (`notification_dispatches`) plus in-memory fallback
so notification deduplication survives restarts and concurrent requests, and catches
all SMTP failures cleanly so stored inquiries are never lost.
"""

import asyncio
import smtplib
import threading
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any, Dict, Optional, Set

from app.core.config import get_settings
from app.core.logging_config import logger
from app.db.database import DatabaseManager, get_database_manager


def _sanitize_header_text(value: Any, max_len: int = 200) -> str:
    """Strips CR/LF/NUL characters to prevent SMTP header injection."""
    cleaned = str(value or "").replace("\r", " ").replace("\n", " ").replace("\x00", "").strip()
    return cleaned[:max_len]


class EmailService:
    """Best-effort server-side SMTP email notifier with durable restart-safe deduplication."""

    def __init__(self, db_manager: Optional[DatabaseManager] = None) -> None:
        self.settings = get_settings()
        self._db_override = db_manager
        self._dedup_lock = threading.Lock()
        self._sent_dispatch_keys: Set[str] = set()

    def _get_db(self) -> Optional[DatabaseManager]:
        if self._db_override is not None:
            return self._db_override
        try:
            return get_database_manager()
        except Exception:
            return None

    @property
    def is_configured(self) -> bool:
        return bool(
            self.settings.SMTP_HOST.strip()
            and self.settings.SMTP_FROM_EMAIL.strip()
        )

    def _reserve_dispatch_key(
        self,
        dispatch_key: str,
        reference_id: str,
        channel: str,
        status_label: str,
        recipient_email: str,
        db_manager: Optional[DatabaseManager] = None,
    ) -> bool:
        """
        Atomically reserves a durable deduplication key in SQLite (or in-memory fallback).
        Returns True if caller owns the dispatch slot, False if already dispatched.
        """
        db = db_manager or self._get_db()
        now_iso = datetime.now(timezone.utc).isoformat()
        if db is not None:
            try:
                with db.connection(write=True) as conn:
                    cur = conn.execute(
                        """
                        INSERT OR IGNORE INTO notification_dispatches (
                            dispatch_key, reference_id, channel, status_label, recipient_email, outcome, created_at
                        ) VALUES (?, ?, ?, ?, ?, 'reserved', ?)
                        """,
                        (dispatch_key, reference_id, channel, status_label, recipient_email, now_iso),
                    )
                    return cur.rowcount == 1
            except Exception as e:
                logger.warning(f"Durable notification dedup check fallback ({type(e).__name__}).")

        with self._dedup_lock:
            if dispatch_key in self._sent_dispatch_keys:
                return False
            if len(self._sent_dispatch_keys) > 4000:
                self._sent_dispatch_keys.clear()
            self._sent_dispatch_keys.add(dispatch_key)
            return True

    def _mark_dispatch_outcome(
        self,
        dispatch_key: str,
        outcome: str,
        db_manager: Optional[DatabaseManager] = None,
    ) -> None:
        db = db_manager or self._get_db()
        if db is None:
            return
        try:
            with db.connection(write=True) as conn:
                conn.execute(
                    "UPDATE notification_dispatches SET outcome = ? WHERE dispatch_key = ?",
                    (outcome, dispatch_key),
                )
        except Exception:
            pass

    def _send_sync(self, to_email: str, subject: str, body: str) -> None:
        safe_to = _sanitize_header_text(to_email, max_len=180)
        safe_from = _sanitize_header_text(self.settings.SMTP_FROM_EMAIL, max_len=180)
        safe_subject = _sanitize_header_text(subject, max_len=240)
        if not safe_to or not safe_from or "@" not in safe_to:
            raise ValueError("Invalid recipient or sender email address.")

        msg = EmailMessage()
        msg["Subject"] = safe_subject
        msg["From"] = safe_from
        msg["To"] = safe_to
        msg.set_content(body)

        host = self.settings.SMTP_HOST.strip()
        port = int(self.settings.SMTP_PORT or 587)
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=10) as server:
                if self.settings.SMTP_USER and self.settings.SMTP_PASSWORD:
                    server.login(self.settings.SMTP_USER.strip(), self.settings.SMTP_PASSWORD)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=10) as server:
                if self.settings.SMTP_USE_TLS:
                    server.starttls()
                if self.settings.SMTP_USER and self.settings.SMTP_PASSWORD:
                    server.login(self.settings.SMTP_USER.strip(), self.settings.SMTP_PASSWORD)
                server.send_message(msg)

    async def _send_best_effort(
        self,
        to_email: str,
        subject: str,
        body: str,
        log_context: str,
        dispatch_key: Optional[str] = None,
        db_manager: Optional[DatabaseManager] = None,
    ) -> bool:
        try:
            await asyncio.to_thread(self._send_sync, to_email, subject, body)
            if dispatch_key:
                self._mark_dispatch_outcome(dispatch_key, "sent", db_manager=db_manager)
            logger.info(f"Sent SMTP notification ({log_context}).")
            return True
        except Exception as e:
            if dispatch_key:
                self._mark_dispatch_outcome(dispatch_key, f"failed:{type(e).__name__}", db_manager=db_manager)
            logger.warning(
                f"SMTP notification failed ({log_context}: {type(e).__name__}); inquiry record remains safely stored."
            )
            return False

    async def notify_inquiry_logged(
        self,
        record: Dict[str, Any],
        db_manager: Optional[DatabaseManager] = None,
    ) -> bool:
        """
        Sends durable deduplicated SMTP notifications when an inquiry is created:
        1. Management / Front Desk alert mailbox
        2. Guest acknowledgement email (preserving non-confirmed-booking disclaimer)
        """
        if not self.is_configured:
            return False

        ref_id = _sanitize_header_text(record.get("referenceId") or "GRD-NEW", max_len=64)
        guest_name = _sanitize_header_text(record.get("fullName") or "Valued Guest", max_len=120)
        guest_email = _sanitize_header_text(record.get("email") or "", max_len=180)
        inquiry_type = _sanitize_header_text(record.get("inquiryType") or "Reservation Inquiry", max_len=80)
        admin_email = _sanitize_header_text(
            self.settings.SMTP_ADMIN_EMAIL.strip() or self.settings.SMTP_FROM_EMAIL.strip(),
            max_len=180,
        )

        admin_sent = False
        admin_key = f"inquiry_logged:admin:{ref_id}:{admin_email.lower()}"
        if admin_email and "@" in admin_email and self._reserve_dispatch_key(
            admin_key, ref_id, "admin_new_inquiry", str(record.get("status") or ""), admin_email.lower(), db_manager=db_manager
        ):
            admin_subject = f"[The Grandora Hotel] New Guest Inquiry Logged: {ref_id}"
            admin_body = (
                f"A new guest inquiry has been recorded.\n\n"
                f"Reference ID: {ref_id}\n"
                f"Inquiry Type: {inquiry_type}\n"
                f"Guest Name: {guest_name}\n"
                f"Email: {guest_email}\n"
                f"Phone: {record.get('phone') or 'Not provided'}\n"
                f"Room Category: {record.get('roomId', '')}\n"
                f"Check-In: {record.get('checkInDate') or 'Not specified'}\n"
                f"Check-Out: {record.get('checkOutDate') or 'Not specified'}\n"
                f"Guests: {record.get('guests', 2)}\n"
                f"Notes: {record.get('message') or 'None'}\n\n"
                f"Note: Inquiries are not confirmed room bookings until confirmed in writing by the Front Desk."
            )
            admin_sent = await self._send_best_effort(
                to_email=admin_email,
                subject=admin_subject,
                body=admin_body,
                log_context=f"management inquiry alert for '{ref_id}'",
                dispatch_key=admin_key,
                db_manager=db_manager,
            )

        guest_sent = False
        guest_key = f"inquiry_logged:guest:{ref_id}:{guest_email.lower()}"
        if guest_email and "@" in guest_email and self._reserve_dispatch_key(
            guest_key, ref_id, "guest_acknowledgement", str(record.get("status") or ""), guest_email.lower(), db_manager=db_manager
        ):
            guest_subject = f"[The Grandora Hotel] Inquiry Received — Reference {ref_id}"
            guest_body = (
                f"Dear {guest_name},\n\n"
                f"Thank you for contacting The Grandora Hotel. Your {inquiry_type.lower()} has been logged "
                f"with our 24-hour Front Desk under Reference ID: {ref_id}.\n\n"
                f"Submitted Summary:\n"
                f"- Room / Space: {record.get('roomId', '')}\n"
                f"- Check-In Date: {record.get('checkInDate') or 'Not specified'}\n"
                f"- Check-Out Date: {record.get('checkOutDate') or 'Not specified'}\n"
                f"- Guests: {record.get('guests', 2)}\n"
                f"- Current Status: {record.get('status', 'Pending Confirmation')}\n\n"
                f"Important Notice: Submitting an inquiry does not constitute a confirmed room reservation. "
                f"Availability and final rates (excluding GST) are confirmed directly in writing by the Front Desk.\n\n"
                f"For immediate assistance, contact our 24-hour Front Desk at 9692229676 or thegrandorahotel@gmail.com.\n"
                f"The Grandora Hotel — Brahmapur (Berhampur), Odisha"
            )
            guest_sent = await self._send_best_effort(
                to_email=guest_email,
                subject=guest_subject,
                body=guest_body,
                log_context=f"guest acknowledgement for '{ref_id}'",
                dispatch_key=guest_key,
                db_manager=db_manager,
            )

        return admin_sent or guest_sent

    async def notify_inquiry_status_updated(
        self,
        previous_status: str,
        updated_record: Dict[str, Any],
        db_manager: Optional[DatabaseManager] = None,
    ) -> bool:
        """
        Notifies the guest via SMTP when an inquiry's operational status actually transitions.
        Uses durable SQLite deduplication so duplicate transitions never resend across restarts or races.
        """
        if not self.is_configured or not updated_record:
            return False

        ref_id = _sanitize_header_text(updated_record.get("referenceId") or "", max_len=64)
        guest_email = _sanitize_header_text(updated_record.get("email") or "", max_len=180)
        guest_name = _sanitize_header_text(updated_record.get("fullName") or "Valued Guest", max_len=120)
        prev_clean = _sanitize_header_text(previous_status, max_len=64)
        new_clean = _sanitize_header_text(updated_record.get("status") or "", max_len=64)
        updated_at = _sanitize_header_text(updated_record.get("updatedAt") or "", max_len=64)

        if not ref_id or not guest_email or "@" not in guest_email or not new_clean:
            return False
        if prev_clean.lower() == new_clean.lower():
            return False

        dispatch_key = f"inquiry_status:{ref_id}:{updated_at}:{prev_clean.lower()}->{new_clean.lower()}"
        if not self._reserve_dispatch_key(
            dispatch_key, ref_id, "guest_status_update", new_clean, guest_email.lower(), db_manager=db_manager
        ):
            return False

        subject = f"[The Grandora Hotel] Inquiry {ref_id} Status Update: {new_clean}"
        body = (
            f"Dear {guest_name},\n\n"
            f"The status of your inquiry ({ref_id}) with The Grandora Hotel has been updated.\n\n"
            f"- Reference ID: {ref_id}\n"
            f"- Previous Status: {prev_clean or 'Pending Confirmation'}\n"
            f"- Updated Status: {new_clean}\n"
            f"- Room / Space: {updated_record.get('roomId', '')}\n"
            f"- Check-In Date: {updated_record.get('checkInDate') or 'Not specified'}\n"
            f"- Check-Out Date: {updated_record.get('checkOutDate') or 'Not specified'}\n\n"
            f"Please note: Availability, final tariff (excluding GST), and reservation terms require written "
            f"confirmation with our 24-hour Front Desk at 9692229676 or thegrandorahotel@gmail.com.\n\n"
            f"Thank you,\nThe Grandora Hotel — Brahmapur (Berhampur), Odisha"
        )

        return await self._send_best_effort(
            to_email=guest_email,
            subject=subject,
            body=body,
            log_context=f"guest status update ({prev_clean} -> {new_clean}) for '{ref_id}'",
            dispatch_key=dispatch_key,
            db_manager=db_manager,
        )


_email_service: EmailService | None = None


def get_email_service() -> EmailService:
    global _email_service
    if _email_service is None:
        _email_service = EmailService()
    return _email_service
