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
import html
import inspect
import re
import smtplib
import ssl
import threading
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import parseaddr
from typing import Any, Dict, List, Optional, Set, Tuple

from app.core.config import get_settings
from app.core.logging_config import logger
from app.db.database import DatabaseManager, get_database_manager

_EMAIL_ADDRESS_RE = re.compile(
    r"^[^@\s,;<>()\[\]\\\"']+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$"
)

_ROOM_DISPLAY_NAMES: Dict[str, str] = {
    "deluxe-room": "Deluxe Room",
    "premium-room": "Premium Room",
    "family-room": "Family Room",
    "executive-suite": "Executive Suite",
    "luxury-suite": "Luxury Suite",
    "grand-suite": "Grand Suite",
}

_STATUS_BADGE_STYLES: Dict[str, Tuple[str, str, str]] = {
    "pending confirmation": ("#FFF7E6", "#B45309", "#E3B35A"),
    "contacted": ("#EFF6FF", "#1D4ED8", "#BFDBFE"),
    "confirmed": ("#ECFDF5", "#047857", "#A7F3D0"),
    "archived": ("#F1F5F9", "#475569", "#CBD5E1"),
}


def format_room_display_name(room_id: Any) -> str:
    """Maps slug room identifiers (e.g. 'deluxe-room') to human-readable luxury room titles."""
    raw = _sanitize_header_text(room_id, max_len=80)
    if not raw:
        return "Standard Guest Accommodation"
    key = raw.lower().strip()
    if key in _ROOM_DISPLAY_NAMES:
        return _ROOM_DISPLAY_NAMES[key]
    return " ".join(part.capitalize() for part in re.split(r"[-_\s]+", raw) if part)


def format_human_readable_date(value: Any) -> str:
    """Formats YYYY-MM-DD dates as '21 December 2026', returning 'Not specified' when blank."""
    cleaned = _sanitize_header_text(value, max_len=32)
    if not cleaned or cleaned.lower() in {"none", "null", "not specified"}:
        return "Not specified"
    for fmt in ("%Y-%m-%d", "%Y/%m/%d"):
        try:
            dt = datetime.strptime(cleaned, fmt)
            return f"{dt.day} {dt.strftime('%B %Y')}"
        except ValueError:
            continue
    return cleaned


def _format_guest_notes(value: Any) -> str:
    """Returns cleaned guest notes or a clear fallback instead of literal 'None'."""
    cleaned = _sanitize_body_text(value, max_len=1000)
    if not cleaned or cleaned.lower() in {"none", "null"}:
        return "No special notes provided"
    return cleaned


def _sanitize_header_text(value: Any, max_len: int = 200) -> str:
    """Strips CR/LF/NUL characters to prevent SMTP header injection."""
    cleaned = str(value or "").replace("\r", " ").replace("\n", " ").replace("\x00", "").strip()
    return cleaned[:max_len]


def _sanitize_body_text(value: Any, max_len: int = 1000) -> str:
    """Strips NUL and non-newline ASCII control chars from email body text."""
    raw = str(value or "").replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    cleaned = "".join(ch for ch in raw if ch == "\n" or ord(ch) >= 32)
    return cleaned.strip()[:max_len]


def _is_valid_email_address(value: str) -> bool:
    return bool(value and len(value) <= 180 and _EMAIL_ADDRESS_RE.match(value))


def _extract_valid_sender(value: str) -> str:
    cleaned = _sanitize_header_text(value, max_len=180)
    if not cleaned or "," in cleaned:
        return ""
    _display, addr = parseaddr(cleaned)
    return cleaned if _is_valid_email_address(addr) else ""


def _build_html_email(subject: str, body: str) -> str:
    """Renders an HTML alternative email with strict HTML escaping on all dynamic text."""
    escaped_subject = html.escape(subject, quote=True)
    escaped_lines = [
        f"<p style=\"margin:0 0 10px 0;\">{html.escape(line, quote=True)}</p>"
        if line.strip()
        else "<div style=\"height:8px;\"></div>"
        for line in body.splitlines()
    ]
    joined_body = "\n".join(escaped_lines)
    return (
        "<!DOCTYPE html>"
        "<html lang=\"en\"><body style=\"margin:0;padding:24px;background:#f3f5f8;"
        "font-family:Georgia,'Times New Roman',serif;color:#1b1f27;\">"
        "<div style=\"max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #c9d1dc;"
        "border-radius:10px;overflow:hidden;\">"
        "<div style=\"background:#1F3A5F;color:#ffffff;padding:20px 24px;border-bottom:3px solid #B08D57;\">"
        "<div style=\"font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#E5C996;\">"
        "The Grandora Hotel &bull; Brahmapur (Berhampur), Odisha</div>"
        f"<h2 style=\"margin:6px 0 0 0;font-size:18px;font-weight:600;color:#ffffff;\">{escaped_subject}</h2>"
        "</div>"
        f"<div style=\"padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;\">"
        f"{joined_body}"
        "</div>"
        "</div></body></html>"
    )


def build_structured_hotel_html_email(
    *,
    eyebrow: str,
    headline: str,
    greeting: str,
    intro: str,
    reference_id: str,
    status_label: str,
    summary_rows: List[Tuple[str, str]],
    notes_text: Optional[str] = None,
    disclaimer_text: str,
) -> str:
    """
    Renders a responsive, WCAG-readable navy/gold/white Grandora Hotel HTML email
    with strict html.escape() applied to every dynamic value.
    """
    esc_eyebrow = html.escape(eyebrow, quote=True)
    esc_headline = html.escape(headline, quote=True)
    esc_greeting = html.escape(greeting, quote=True)
    esc_intro = html.escape(intro, quote=True)
    esc_ref = html.escape(reference_id, quote=True)
    esc_status = html.escape(status_label, quote=True)
    esc_disclaimer = html.escape(disclaimer_text, quote=True)

    bg_hex, fg_hex, border_hex = _STATUS_BADGE_STYLES.get(
        status_label.strip().lower(), ("#FFF7E6", "#B45309", "#E3B35A")
    )

    rows_html = "\n".join(
        (
            "<tr>"
            f"<td style=\"padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;"
            f"font-weight:600;color:#4A5260;width:38%;vertical-align:top;\">{html.escape(k, quote=True)}</td>"
            f"<td style=\"padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;"
            f"font-weight:500;color:#1B1F27;vertical-align:top;\">{html.escape(v, quote=True)}</td>"
            "</tr>"
        )
        for k, v in summary_rows
    )

    notes_block = ""
    if notes_text is not None:
        esc_notes = html.escape(notes_text, quote=True).replace("\n", "<br/>")
        notes_block = (
            "<div style=\"margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;"
            "border-radius:8px;\">"
            "<div style=\"font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;"
            "color:#8A6A35;margin-bottom:4px;\">Guest Notes &amp; Special Requests</div>"
            f"<div style=\"font-size:13px;color:#1B1F27;line-height:1.5;\">{esc_notes}</div>"
            "</div>"
        )

    return (
        "<!DOCTYPE html>"
        "<html lang=\"en\"><head><meta charset=\"UTF-8\"/>"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1.0\"/></head>"
        "<body style=\"margin:0;padding:16px;background:#F3F5F8;"
        "font-family:Arial,Helvetica,sans-serif;color:#1B1F27;\">"
        "<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">"
        "<tr><td align=\"center\">"
        "<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" "
        "style=\"max-width:620px;background:#FFFFFF;border:1px solid #C9D1DC;border-radius:10px;overflow:hidden;\">"
        "<tr><td style=\"background:#1F3A5F;padding:22px 24px;border-bottom:3px solid #B08D57;\">"
        "<div style=\"font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#E5C996;"
        f"font-weight:700;\">{esc_eyebrow}</div>"
        f"<h1 style=\"margin:6px 0 0 0;font-family:Georgia,'Times New Roman',serif;font-size:21px;"
        f"font-weight:700;color:#FFFFFF;line-height:1.3;\">{esc_headline}</h1>"
        "</td></tr>"
        "<tr><td style=\"padding:24px;\">"
        f"<p style=\"margin:0 0 12px 0;font-size:14px;font-weight:600;color:#1F3A5F;\">{esc_greeting}</p>"
        f"<p style=\"margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#1B1F27;\">{esc_intro}</p>"
        "<div style=\"margin-bottom:18px;padding:12px 14px;background:#F8FAFC;border:1px solid #C9D1DC;"
        "border-left:4px solid #B08D57;border-radius:6px;\">"
        "<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\"><tr>"
        "<td style=\"vertical-align:middle;\">"
        "<div style=\"font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#4A5260;"
        "font-weight:700;\">Inquiry Reference ID</div>"
        f"<div style=\"margin-top:2px;font-family:'Courier New',monospace;font-size:16px;"
        f"font-weight:700;color:#1F3A5F;\">{esc_ref}</div>"
        "</td>"
        "<td align=\"right\" style=\"vertical-align:middle;\">"
        f"<span style=\"display:inline-block;padding:5px 11px;border-radius:999px;font-size:11px;"
        f"font-weight:700;background:{bg_hex};color:{fg_hex};border:1px solid {border_hex};\">{esc_status}</span>"
        "</td>"
        "</tr></table></div>"
        "<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" "
        "style=\"border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;\">"
        f"{rows_html}"
        "</table>"
        f"{notes_block}"
        "<div style=\"margin-top:18px;padding:12px 14px;background:#FFF7E6;border:1px solid #E3B35A;"
        "border-radius:8px;font-size:12px;line-height:1.55;color:#744210;\">"
        f"<strong>Important Notice:</strong> {esc_disclaimer}"
        "</div>"
        "</td></tr>"
        "<tr><td style=\"background:#1B1F27;padding:18px 24px;border-top:2px solid #B08D57;"
        "color:#E2E8F0;font-size:12px;line-height:1.6;\">"
        "<div style=\"font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:700;"
        "color:#FFFFFF;\">The Grandora Hotel</div>"
        "<div style=\"color:#E5C996;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;"
        "margin-top:2px;\">Luxury &bull; Comfort &bull; Hospitality</div>"
        "<div style=\"margin-top:8px;color:#CBD5E1;\">Institute Park, Pallur Hills, Golanthara, Near NIST, "
        "Brahmapur (Berhampur), Odisha 761008, India</div>"
        "<div style=\"margin-top:4px;color:#CBD5E1;\">24-Hour Front Desk: <strong style=\"color:#FFFFFF;\">"
        "9692229676</strong> &middot; Email: <strong style=\"color:#FFFFFF;\">thegrandorahotel@gmail.com</strong></div>"
        "</td></tr>"
        "</table>"
        "</td></tr></table></body></html>"
    )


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

    def _send_sync(
        self,
        to_email: str,
        subject: str,
        body: str,
        html_body: Optional[str] = None,
    ) -> None:
        safe_to = _sanitize_header_text(to_email, max_len=180)
        safe_from = _extract_valid_sender(self.settings.SMTP_FROM_EMAIL)
        safe_subject = _sanitize_header_text(subject, max_len=240)
        if not _is_valid_email_address(safe_to) or not safe_from:
            raise ValueError("Invalid recipient or sender email address.")

        msg = EmailMessage()
        msg["Subject"] = safe_subject
        msg["From"] = safe_from
        msg["To"] = safe_to
        msg.set_content(body)
        msg.add_alternative(html_body or _build_html_email(safe_subject, body), subtype="html")

        host = _sanitize_header_text(self.settings.SMTP_HOST, max_len=255)
        port = int(self.settings.SMTP_PORT or 587)
        if not host or port <= 0 or port > 65535:
            raise ValueError("Invalid SMTP host or port configuration.")

        tls_context = ssl.create_default_context()
        smtp_user = self.settings.SMTP_USER.strip()
        smtp_password = self.settings.SMTP_PASSWORD
        has_auth = bool(smtp_user and smtp_password)

        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=10, context=tls_context) as server:
                if has_auth:
                    server.login(smtp_user, smtp_password)
                server.send_message(msg)
        else:
            if has_auth and not self.settings.SMTP_USE_TLS:
                raise ValueError("Refusing plaintext SMTP authentication without TLS encryption.")
            with smtplib.SMTP(host, port, timeout=10) as server:
                if self.settings.SMTP_USE_TLS:
                    server.starttls(context=tls_context)
                if has_auth:
                    server.login(smtp_user, smtp_password)
                server.send_message(msg)

    def _invoke_send_sync(
        self,
        to_email: str,
        subject: str,
        body: str,
        html_body: Optional[str] = None,
    ) -> None:
        """Invokes _send_sync while remaining backward-compatible with 3-arg test stubs."""
        if html_body is not None:
            try:
                sig = inspect.signature(self._send_sync)
                if "html_body" in sig.parameters or any(
                    p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
                ):
                    self._send_sync(to_email, subject, body, html_body=html_body)
                    return
            except (TypeError, ValueError):
                pass
        self._send_sync(to_email, subject, body)

    async def _send_best_effort(
        self,
        to_email: str,
        subject: str,
        body: str,
        log_context: str,
        dispatch_key: Optional[str] = None,
        db_manager: Optional[DatabaseManager] = None,
        html_body: Optional[str] = None,
    ) -> bool:
        try:
            await asyncio.to_thread(
                self._invoke_send_sync, to_email, subject, body, html_body
            )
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
        guest_phone = _sanitize_header_text(record.get("phone") or "Not provided", max_len=40)
        inquiry_type = _sanitize_header_text(record.get("inquiryType") or "Reservation Inquiry", max_len=80)
        room_label = format_room_display_name(record.get("roomId"))
        check_in = format_human_readable_date(record.get("checkInDate"))
        check_out = format_human_readable_date(record.get("checkOutDate"))
        guests_count = _sanitize_header_text(record.get("guests", 2), max_len=16)
        status_text = _sanitize_header_text(record.get("status") or "Pending Confirmation", max_len=64)
        guest_notes = _format_guest_notes(record.get("message"))
        admin_email = _sanitize_header_text(
            self.settings.SMTP_ADMIN_EMAIL.strip() or self.settings.SMTP_FROM_EMAIL.strip(),
            max_len=180,
        )

        admin_disclaimer = (
            "Inquiries are not confirmed room bookings until reviewed and confirmed in writing by the Front Desk."
        )
        guest_disclaimer = (
            "Submitting an inquiry does not constitute a confirmed room reservation. "
            "Availability and final rates (excluding GST) are confirmed directly in writing by the Front Desk."
        )

        admin_sent = False
        admin_key = f"inquiry_logged:admin:{ref_id}:{admin_email.lower()}"
        if _is_valid_email_address(admin_email) and self._reserve_dispatch_key(
            admin_key, ref_id, "admin_new_inquiry", status_text, admin_email.lower(), db_manager=db_manager
        ):
            admin_subject = f"[The Grandora Hotel] New Guest Inquiry Logged: {ref_id}"
            admin_body = (
                f"The Grandora Hotel — Front Desk Management Alert\n\n"
                f"A new guest inquiry has been logged.\n\n"
                f"Reference ID: {ref_id}\n"
                f"Current Status: {status_text}\n"
                f"Inquiry Type: {inquiry_type}\n"
                f"Guest Name: {guest_name}\n"
                f"Email: {guest_email}\n"
                f"Phone: {guest_phone}\n"
                f"Room / Space: {room_label}\n"
                f"Check-In Date: {check_in}\n"
                f"Check-Out Date: {check_out}\n"
                f"Guests: {guests_count}\n"
                f"Guest Notes: {guest_notes}\n\n"
                f"Note: {admin_disclaimer}\n"
                f"The Grandora Hotel · 24-Hour Front Desk: 9692229676 · thegrandorahotel@gmail.com"
            )
            admin_html = build_structured_hotel_html_email(
                eyebrow="Front Desk Management Notification",
                headline=f"New Guest Inquiry — {ref_id}",
                greeting="Dear Front Desk Team,",
                intro="A new guest inquiry has been submitted on The Grandora Hotel website and awaits review.",
                reference_id=ref_id,
                status_label=status_text,
                summary_rows=[
                    ("Guest Name", guest_name),
                    ("Email Address", guest_email or "Not provided"),
                    ("Phone Number", guest_phone),
                    ("Inquiry Type", inquiry_type),
                    ("Room / Space", room_label),
                    ("Check-In Date", check_in),
                    ("Check-Out Date", check_out),
                    ("Guests", guests_count),
                ],
                notes_text=guest_notes,
                disclaimer_text=admin_disclaimer,
            )
            admin_sent = await self._send_best_effort(
                to_email=admin_email,
                subject=admin_subject,
                body=admin_body,
                log_context=f"management inquiry alert for '{ref_id}'",
                dispatch_key=admin_key,
                db_manager=db_manager,
                html_body=admin_html,
            )

        guest_sent = False
        guest_key = f"inquiry_logged:guest:{ref_id}:{guest_email.lower()}"
        if _is_valid_email_address(guest_email) and self._reserve_dispatch_key(
            guest_key, ref_id, "guest_acknowledgement", status_text, guest_email.lower(), db_manager=db_manager
        ):
            guest_subject = f"[The Grandora Hotel] Inquiry Received — Reference {ref_id}"
            guest_body = (
                f"Dear {guest_name},\n\n"
                f"Thank you for contacting The Grandora Hotel. Your {inquiry_type.lower()} has been logged "
                f"with our 24-hour Front Desk under Reference ID: {ref_id}.\n\n"
                f"Submitted Summary:\n"
                f"- Inquiry Type: {inquiry_type}\n"
                f"- Room / Space: {room_label}\n"
                f"- Check-In Date: {check_in}\n"
                f"- Check-Out Date: {check_out}\n"
                f"- Guests: {guests_count}\n"
                f"- Current Status: {status_text}\n"
                f"- Special Notes: {guest_notes}\n\n"
                f"Important Notice: {guest_disclaimer}\n\n"
                f"For immediate assistance, contact our 24-hour Front Desk at 9692229676 or thegrandorahotel@gmail.com.\n"
                f"The Grandora Hotel — Brahmapur (Berhampur), Odisha"
            )
            guest_html = build_structured_hotel_html_email(
                eyebrow="The Grandora Hotel • Guest Concierge",
                headline="Your Inquiry Has Been Received",
                greeting=f"Dear {guest_name},",
                intro=(
                    f"Thank you for contacting The Grandora Hotel. Your {inquiry_type.lower()} has been "
                    "recorded with our 24-hour Front Desk team for personal review."
                ),
                reference_id=ref_id,
                status_label=status_text,
                summary_rows=[
                    ("Inquiry Type", inquiry_type),
                    ("Room / Space", room_label),
                    ("Check-In Date", check_in),
                    ("Check-Out Date", check_out),
                    ("Number of Guests", guests_count),
                    ("Contact Email", guest_email),
                ],
                notes_text=guest_notes,
                disclaimer_text=guest_disclaimer,
            )
            guest_sent = await self._send_best_effort(
                to_email=guest_email,
                subject=guest_subject,
                body=guest_body,
                log_context=f"guest acknowledgement for '{ref_id}'",
                dispatch_key=guest_key,
                db_manager=db_manager,
                html_body=guest_html,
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

        if not ref_id or not _is_valid_email_address(guest_email) or not new_clean:
            return False
        if prev_clean.lower() == new_clean.lower():
            return False

        dispatch_key = f"inquiry_status:{ref_id}:{updated_at}:{prev_clean.lower()}->{new_clean.lower()}"
        if not self._reserve_dispatch_key(
            dispatch_key, ref_id, "guest_status_update", new_clean, guest_email.lower(), db_manager=db_manager
        ):
            return False

        room_label = format_room_display_name(updated_record.get("roomId"))
        check_in = format_human_readable_date(updated_record.get("checkInDate"))
        check_out = format_human_readable_date(updated_record.get("checkOutDate"))
        guests_count = _sanitize_header_text(updated_record.get("guests", 2), max_len=16)
        status_disclaimer = (
            "This inquiry status update is not a paid booking receipt or final room reservation. "
            "Availability, final tariff (excluding GST), and reservation terms require written "
            "confirmation with our 24-hour Front Desk at 9692229676 or thegrandorahotel@gmail.com."
        )

        subject = f"[The Grandora Hotel] Inquiry {ref_id} Status Update: {new_clean}"
        body = (
            f"Dear {guest_name},\n\n"
            f"The status of your inquiry ({ref_id}) with The Grandora Hotel has been updated.\n\n"
            f"- Reference ID: {ref_id}\n"
            f"- Previous Status: {prev_clean or 'Pending Confirmation'}\n"
            f"- Updated Status: {new_clean}\n"
            f"- Room / Space: {room_label}\n"
            f"- Check-In Date: {check_in}\n"
            f"- Check-Out Date: {check_out}\n"
            f"- Guests: {guests_count}\n\n"
            f"Please note: {status_disclaimer}\n\n"
            f"Thank you,\nThe Grandora Hotel — Brahmapur (Berhampur), Odisha"
        )
        html_body = build_structured_hotel_html_email(
            eyebrow="The Grandora Hotel • Inquiry Status Update",
            headline=f"Inquiry Status Updated: {new_clean}",
            greeting=f"Dear {guest_name},",
            intro=f"The Front Desk has updated the status of your inquiry ({ref_id}) at The Grandora Hotel.",
            reference_id=ref_id,
            status_label=new_clean,
            summary_rows=[
                ("Previous Status", prev_clean or "Pending Confirmation"),
                ("Updated Status", new_clean),
                ("Room / Space", room_label),
                ("Check-In Date", check_in),
                ("Check-Out Date", check_out),
                ("Number of Guests", guests_count),
            ],
            disclaimer_text=status_disclaimer,
        )

        return await self._send_best_effort(
            to_email=guest_email,
            subject=subject,
            body=body,
            log_context=f"guest status update ({prev_clean} -> {new_clean}) for '{ref_id}'",
            dispatch_key=dispatch_key,
            db_manager=db_manager,
            html_body=html_body,
        )


_email_service: EmailService | None = None


def get_email_service() -> EmailService:
    global _email_service
    if _email_service is None:
        _email_service = EmailService()
    return _email_service
