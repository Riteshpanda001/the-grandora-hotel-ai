"""
Inquiry Repository for The Grandora Hotel.

Backed by the authoritative SQLite DatabaseManager (`backend/data/grandora.db`):
- Safe guest-count validation and explicit migration record validation.
- Safe parameterized queries preventing SQL injection.
- Primary Supabase user UUID ownership isolation and verified-email explicit linking.
- Admin management filters/sorting/pagination and operational audit logging.
- Reversible JSON export and snapshot backup support.
"""

import hashlib
import hmac
import json
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Dict, Any, Optional

from app.core.config import get_settings
from app.core.logging_config import logger
from app.db.database import DatabaseManager, get_database_manager
from app.db.audit_repo import AuditLogRepository


ALLOWED_SORT_COLUMNS = {
    "receivedAt": "received_at",
    "checkInDate": "check_in_date",
    "status": "status",
    "fullName": "full_name",
    "roomId": "room_id",
}

_EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class InquiryRepository:
    """Authoritative SQLite inquiry persistence repository."""

    def __init__(
        self,
        db_path: Optional[Path] = None,
        json_path: Optional[Path] = None,
        db_manager: Optional[DatabaseManager] = None,
    ):
        settings = get_settings()
        self.vector_store_dir = settings.RESOLVED_VECTOR_STORE_DIR
        self.data_dir = settings.RESOLVED_DATA_DIR
        self.json_path = json_path or (self.data_dir / "inquiries.json")
        if db_manager is not None:
            self.db = db_manager
        elif db_path is not None:
            self.db = DatabaseManager(db_path=db_path)
        else:
            self.db = get_database_manager()
        self.db_path = self.db.db_path
        self.audit = AuditLogRepository(self.db)

    @staticmethod
    def _parse_guests(raw_value: Any, *, allow_null: bool = True, default: int = 2) -> int:
        """
        Safely parses inquiry guest counts without crashing on `None` (`int(None)`),
        while rejecting invalid booleans, malformed strings, or out-of-range counts.
        """
        if raw_value is None:
            if allow_null:
                return default
            raise ValueError("Guest count cannot be null.")

        if isinstance(raw_value, bool):
            raise ValueError("Guest count cannot be a boolean.")

        if isinstance(raw_value, str):
            stripped = raw_value.strip()
            if not stripped:
                if allow_null:
                    return default
                raise ValueError("Guest count cannot be empty.")
            try:
                parsed = int(stripped)
            except ValueError as exc:
                raise ValueError(f"Invalid guest count '{raw_value}'.") from exc
        elif isinstance(raw_value, int):
            parsed = raw_value
        else:
            raise ValueError(f"Unsupported guest count type: {type(raw_value).__name__}")

        if parsed < 1 or parsed > 200:
            raise ValueError(f"Guest count {parsed} must be between 1 and 200.")
        return parsed

    @staticmethod
    def _validate_imported_record(item: Any) -> Optional[Dict[str, Any]]:
        """Validates a raw JSON inquiry record before SQLite migration insertion."""
        if not isinstance(item, dict):
            return None

        ref_id = str(item.get("referenceId") or "").strip()
        full_name = str(item.get("fullName") or "").strip()
        email = str(item.get("email") or "").strip()

        if not ref_id or len(full_name) < 2 or not _EMAIL_REGEX.match(email):
            return None

        try:
            guests = InquiryRepository._parse_guests(item.get("guests"), allow_null=True, default=2)
        except ValueError as exc:
            logger.warning(f"Skipping invalid migrated inquiry '{ref_id}': {exc}")
            return None

        return {
            "referenceId": ref_id,
            "receivedAt": str(item.get("receivedAt") or datetime.now(timezone.utc).isoformat()),
            "fullName": full_name,
            "email": email,
            "phone": str(item.get("phone") or ""),
            "checkInDate": item.get("checkInDate"),
            "checkOutDate": item.get("checkOutDate"),
            "guests": guests,
            "roomId": str(item.get("roomId") or "deluxe-room").strip() or "deluxe-room",
            "inquiryType": str(item.get("inquiryType") or "Reservation Inquiry").strip() or "Reservation Inquiry",
            "message": str(item.get("message") or ""),
            "status": str(item.get("status") or "Pending Confirmation").strip() or "Pending Confirmation",
            "userId": item.get("userId"),
            "adminNotes": str(item.get("adminNotes") or ""),
            "assignedStaff": str(item.get("assignedStaff") or ""),
            "updatedAt": item.get("updatedAt"),
            "updatedBy": item.get("updatedBy"),
        }

    @staticmethod
    def hash_claim_token(claim_token: Optional[str]) -> Optional[str]:
        cleaned = (claim_token or "").strip()
        if not cleaned:
            return None
        return hashlib.sha256(cleaned.encode("utf-8")).hexdigest()

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
        """Maps an SQLite row to the Grandora inquiry API dictionary format (camelCase)."""
        return {
            "referenceId": row["reference_id"],
            "receivedAt": row["received_at"],
            "fullName": row["full_name"],
            "email": row["email"],
            "phone": row["phone"] or "",
            "checkInDate": row["check_in_date"],
            "checkOutDate": row["check_out_date"],
            "guests": int(row["guests"]),
            "roomId": row["room_id"],
            "inquiryType": row["inquiry_type"],
            "message": row["message"] or "",
            "status": row["status"],
            "userId": row["user_id"],
            "adminNotes": row["admin_notes"] or "",
            "assignedStaff": row["assigned_staff"] or "",
            "updatedAt": row["updated_at"],
            "updatedBy": row["updated_by"],
        }

    @staticmethod
    def _parse_utc_timestamp(ts: Optional[str]) -> Optional[datetime]:
        if not ts:
            return None
        try:
            dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except ValueError:
            return None

    # -------------------------------------------------------------------------
    # Backup & Reversible Export
    # -------------------------------------------------------------------------

    def create_json_backup(self, target_dir: Optional[Path] = None) -> Optional[Path]:
        """Creates a timestamped backup snapshot of all authoritative SQLite inquiries."""
        backup_dir = target_dir or self.db._default_backups_dir()
        backup_dir.mkdir(parents=True, exist_ok=True)
        timestamp = int(time.time())
        backup_path = backup_dir / f"inquiries.json.bak.{timestamp}"
        try:
            records = self.list_all(limit=10000)
            backup_path.write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8")
            self.audit.record(
                event_type="INQUIRY_JSON_BACKUP",
                actor_role="system",
                target_type="backup",
                target_id=backup_path.name,
                details={"record_count": len(records)},
            )
            logger.info(f"Created inquiries snapshot backup at '{backup_path}'")
            return backup_path
        except Exception as e:
            logger.error(f"Failed to create inquiries backup: {e}")
            return None

    def migrate_from_json(self, json_records: Optional[List[Dict[str, Any]]] = None) -> int:
        """
        Explicit transactional import from validated JSON using INSERT OR IGNORE so existing
        authoritative SQLite records are never overwritten or duplicated.
        """
        if json_records is None:
            if not self.json_path.exists():
                return 0
            with open(self.json_path, "r", encoding="utf-8") as f:
                json_records = json.load(f)

        if not isinstance(json_records, list):
            return 0

        validated_records: List[Dict[str, Any]] = []
        for item in json_records:
            clean = self._validate_imported_record(item)
            if clean is not None:
                validated_records.append(clean)

        if not validated_records:
            return 0

        migrated_count = 0
        with self.db.connection(write=True) as conn:
            for item in validated_records:
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO inquiries (
                        reference_id, received_at, full_name, email, phone,
                        check_in_date, check_out_date, guests, room_id, inquiry_type,
                        message, status, user_id, admin_notes, assigned_staff,
                        updated_at, updated_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["referenceId"],
                        item["receivedAt"],
                        item["fullName"],
                        item["email"],
                        item["phone"],
                        item["checkInDate"],
                        item["checkOutDate"],
                        item["guests"],
                        item["roomId"],
                        item["inquiryType"],
                        item["message"],
                        item["status"],
                        item["userId"],
                        item["adminNotes"],
                        item["assignedStaff"],
                        item["updatedAt"],
                        item["updatedBy"],
                    ),
                )
                migrated_count += cur.rowcount

        logger.info(f"Imported {migrated_count} new inquiries to SQLite.")
        return migrated_count

    def export_to_json(self, target_path: Optional[Path] = None) -> int:
        """Reversible export: writes a snapshot of SQLite inquiries to the specified JSON file."""
        out_path = target_path or (self.data_dir / "inquiries_export.json")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        inquiries = self.list_all(limit=10000)
        out_path.write_text(json.dumps(inquiries, indent=2, ensure_ascii=False), encoding="utf-8")
        logger.info(f"Exported {len(inquiries)} inquiries from SQLite to '{out_path}'")
        return len(inquiries)

    # -------------------------------------------------------------------------
    # Core Inquiry Operations
    # -------------------------------------------------------------------------

    def create(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Inserts a new inquiry into SQLite in an atomic transaction."""
        guests_val = self._parse_guests(record.get("guests"), allow_null=True, default=2)

        with self.db.connection(write=True) as conn:
            conn.execute(
                """
                INSERT INTO inquiries (
                    reference_id, received_at, full_name, email, phone,
                    check_in_date, check_out_date, guests, room_id, inquiry_type,
                    message, status, user_id, claim_token_hash, admin_notes, assigned_staff,
                    updated_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["referenceId"],
                    record["receivedAt"],
                    record["fullName"].strip(),
                    record["email"].strip(),
                    record.get("phone", "") or "",
                    record.get("checkInDate"),
                    record.get("checkOutDate"),
                    guests_val,
                    record.get("roomId", "deluxe-room"),
                    record.get("inquiryType", "Reservation Inquiry"),
                    record.get("message", "") or "",
                    record.get("status", "Pending Confirmation"),
                    record.get("userId"),
                    record.get("claimTokenHash"),
                    record.get("adminNotes", "") or "",
                    record.get("assignedStaff", "") or "",
                    record.get("updatedAt"),
                    record.get("updatedBy"),
                ),
            )

        self.audit.record(
            event_type="INQUIRY_CREATED",
            actor_id=record.get("userId") or "anonymous",
            actor_role="guest" if record.get("userId") else "public",
            target_type="inquiry",
            target_id=record["referenceId"],
            details={"roomId": record.get("roomId"), "inquiryType": record.get("inquiryType")},
        )
        saved = {k: v for k, v in record.items() if k != "claimTokenHash"}
        saved["guests"] = guests_val
        return saved

    def find_recent_duplicate(
        self,
        email: str,
        room_id: str,
        check_in_date: Optional[str],
        check_out_date: Optional[str],
        within_minutes: int = 5,
    ) -> Optional[Dict[str, Any]]:
        """Checks if an identical inquiry was recently submitted by the same email using UTC parsing."""
        clean_email = email.strip().lower()
        cutoff_dt = datetime.fromtimestamp(
            time.time() - max(1, within_minutes) * 60, tz=timezone.utc
        )
        with self.db.connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM inquiries
                WHERE LOWER(email) = ?
                  AND room_id = ?
                  AND COALESCE(check_in_date, '') = COALESCE(?, '')
                  AND COALESCE(check_out_date, '') = COALESCE(?, '')
                ORDER BY received_at DESC
                LIMIT 20
                """,
                (clean_email, room_id, check_in_date, check_out_date),
            ).fetchall()

        for row in rows:
            parsed_dt = self._parse_utc_timestamp(row["received_at"])
            if parsed_dt is not None and parsed_dt >= cutoff_dt:
                return self._row_to_dict(row)
        return None

    def get_by_reference(self, reference_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single inquiry by its unique reference ID."""
        with self.db.connection(write=False) as conn:
            row = conn.execute(
                "SELECT * FROM inquiries WHERE reference_id = ?",
                (reference_id.strip(),),
            ).fetchone()
            return self._row_to_dict(row) if row else None

    def get_by_user(self, user_id: str) -> List[Dict[str, Any]]:
        """Strict guest ownership lookup using authenticated Supabase user UUID only."""
        clean_user_id = (user_id or "").strip()
        if not clean_user_id:
            return []

        with self.db.connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM inquiries
                WHERE user_id = ?
                ORDER BY received_at DESC
                """,
                (clean_user_id,),
            ).fetchall()
            return [self._row_to_dict(r) for r in rows]

    def link_owner_if_unowned(
        self,
        user_id: str,
        verified_email: str,
        reference_id: str,
        claim_token: str,
    ) -> bool:
        """
        Atomically binds an unowned (`user_id IS NULL`) inquiry to `user_id` ONLY when:
        1. `claim_token` matches stored SHA-256 `claim_token_hash` (constant-time).
        2. `verified_email` matches the inquiry's email address.
        3. The inquiry is still unowned (`user_id IS NULL`).
        Clears `claim_token_hash` on success so tokens are single-use and immune to concurrent races.
        """
        clean_uid = (user_id or "").strip()
        clean_email = (verified_email or "").strip().lower()
        clean_ref = (reference_id or "").strip()
        presented_hash = self.hash_claim_token(claim_token)
        if not clean_uid or not clean_email or not clean_ref or not presented_hash:
            return False

        now_utc = datetime.now(timezone.utc)
        now_iso = now_utc.isoformat()
        ttl_hours = max(1, int(get_settings().INQUIRY_CLAIM_TOKEN_TTL_HOURS or 24))
        with self.db.connection(write=True) as conn:
            row = conn.execute(
                "SELECT reference_id, email, user_id, claim_token_hash, received_at FROM inquiries WHERE reference_id = ?",
                (clean_ref,),
            ).fetchone()
            if row is None or row["user_id"] is not None:
                return False

            stored_hash = row["claim_token_hash"]
            if not stored_hash or not hmac.compare_digest(presented_hash, str(stored_hash)):
                return False

            # Enforce claim token expiration based on inquiry creation timestamp
            received_dt = self._parse_utc_timestamp(row["received_at"])
            if received_dt is None or (now_utc - received_dt) > timedelta(hours=ttl_hours):
                conn.execute(
                    "UPDATE inquiries SET claim_token_hash = NULL WHERE reference_id = ? AND user_id IS NULL",
                    (clean_ref,),
                )
                return False

            if str(row["email"] or "").strip().lower() != clean_email:
                return False

            cur = conn.execute(
                """
                UPDATE inquiries
                SET user_id = ?, claim_token_hash = NULL, updated_at = ?, updated_by = ?
                WHERE reference_id = ?
                  AND user_id IS NULL
                  AND claim_token_hash = ?
                  AND LOWER(email) = ?
                """,
                (clean_uid, now_iso, clean_uid, clean_ref, str(stored_hash), clean_email),
            )
            claimed = cur.rowcount == 1

        if claimed:
            self.audit.record(
                event_type="INQUIRY_OWNERSHIP_LINKED",
                actor_id=clean_uid,
                actor_role="guest",
                target_type="inquiry",
                target_id=clean_ref,
                details={"claim_proof": "token_and_verified_email"},
            )
        return claimed

    @staticmethod
    def _build_filter_clause(
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        room_filter: Optional[str] = None,
        inquiry_type_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> tuple[str, List[Any]]:
        """Constructs a strictly parameterized WHERE clause for admin inquiry queries."""
        params: List[Any] = []
        conditions: List[str] = []

        if status_filter and status_filter.strip().lower() != "all":
            conditions.append("LOWER(status) = ?")
            params.append(status_filter.strip().lower())

        if room_filter and room_filter.strip().lower() != "all":
            conditions.append("LOWER(room_id) = ?")
            params.append(room_filter.strip().lower())

        if inquiry_type_filter and inquiry_type_filter.strip().lower() != "all":
            conditions.append("LOWER(inquiry_type) = ?")
            params.append(inquiry_type_filter.strip().lower())

        if date_from and date_from.strip():
            conditions.append("SUBSTR(received_at, 1, 10) >= ?")
            params.append(date_from.strip())

        if date_to and date_to.strip():
            conditions.append("SUBSTR(received_at, 1, 10) <= ?")
            params.append(date_to.strip())

        if search and search.strip():
            q = f"%{search.strip().lower()}%"
            conditions.append(
                "(LOWER(reference_id) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(inquiry_type) LIKE ?)"
            )
            params.extend([q, q, q, q, q])

        where_sql = f" WHERE {' AND '.join(conditions)}" if conditions else ""
        return where_sql, params

    def list_all(
        self,
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        room_filter: Optional[str] = None,
        inquiry_type_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        sort_by: str = "receivedAt",
        sort_order: str = "desc",
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """Administrative query with parameterized filtering, sorting, and pagination."""
        where_sql, params = self._build_filter_clause(
            status_filter=status_filter,
            search=search,
            room_filter=room_filter,
            inquiry_type_filter=inquiry_type_filter,
            date_from=date_from,
            date_to=date_to,
        )
        col = ALLOWED_SORT_COLUMNS.get(sort_by, "received_at")
        direction = "ASC" if str(sort_order).lower() == "asc" else "DESC"
        query = f"SELECT * FROM inquiries{where_sql} ORDER BY {col} {direction} LIMIT ? OFFSET ?"
        params.extend([max(1, min(10000, int(limit))), max(0, int(offset))])

        with self.db.connection(write=False) as conn:
            rows = conn.execute(query, params).fetchall()
            return [self._row_to_dict(r) for r in rows]

    def count_filtered(
        self,
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        room_filter: Optional[str] = None,
        inquiry_type_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> int:
        where_sql, params = self._build_filter_clause(
            status_filter=status_filter,
            search=search,
            room_filter=room_filter,
            inquiry_type_filter=inquiry_type_filter,
            date_from=date_from,
            date_to=date_to,
        )
        query = f"SELECT COUNT(*) FROM inquiries{where_sql}"

        with self.db.connection(write=False) as conn:
            row = conn.execute(query, params).fetchone()
            return int(row[0]) if row else 0

    def update_with_previous(
        self,
        reference_id: str,
        update_data: Dict[str, Any],
        admin_identity: str,
    ) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
        """
        Atomically captures previous operational status and updates inquiry fields inside
        a single serialized write transaction, preventing concurrent duplicate status transitions.
        Returns `(updated_record, previous_status)`.
        """
        clean_ref = reference_id.strip()
        now_iso = datetime.now(timezone.utc).isoformat()
        fields: List[str] = ["updated_at = ?", "updated_by = ?"]
        params: List[Any] = [now_iso, admin_identity]

        if "status" in update_data and update_data["status"] is not None:
            fields.append("status = ?")
            params.append(update_data["status"].strip())
        if "adminNotes" in update_data and update_data["adminNotes"] is not None:
            fields.append("admin_notes = ?")
            params.append(update_data["adminNotes"].strip())
        if "assignedStaff" in update_data and update_data["assignedStaff"] is not None:
            fields.append("assigned_staff = ?")
            params.append(update_data["assignedStaff"].strip())

        params.append(clean_ref)
        sql = f"UPDATE inquiries SET {', '.join(fields)} WHERE reference_id = ?"

        previous_status: Optional[str] = None
        with self.db.connection(write=True) as conn:
            prev_row = conn.execute(
                "SELECT status FROM inquiries WHERE reference_id = ?",
                (clean_ref,),
            ).fetchone()
            if prev_row is None:
                return None, None
            previous_status = str(prev_row["status"] or "")

            cur = conn.execute(sql, params)
            if cur.rowcount == 0:
                return None, None

        self.audit.record(
            event_type="INQUIRY_UPDATED",
            actor_id=admin_identity,
            actor_role="admin",
            target_type="inquiry",
            target_id=clean_ref,
            details={k: v for k, v in update_data.items() if k in {"status", "assignedStaff"}},
        )
        return self.get_by_reference(clean_ref), previous_status

    def update(
        self,
        reference_id: str,
        update_data: Dict[str, Any],
        admin_identity: str,
    ) -> Optional[Dict[str, Any]]:
        """Updates inquiry operational status and notes inside a transaction."""
        updated, _prev = self.update_with_previous(reference_id, update_data, admin_identity)
        return updated

    def delete(self, reference_id: str, actor_identity: str = "admin") -> bool:
        """Deletes an inquiry from SQLite and records an audit event."""
        clean_ref = reference_id.strip()
        with self.db.connection(write=True) as conn:
            cur = conn.execute("DELETE FROM inquiries WHERE reference_id = ?", (clean_ref,))
            deleted = cur.rowcount > 0

        if deleted:
            self.audit.record(
                event_type="INQUIRY_DELETED",
                actor_id=actor_identity,
                actor_role="admin",
                target_type="inquiry",
                target_id=clean_ref,
                details={},
            )
        return deleted

    def get_stats(self) -> Dict[str, int]:
        """Calculates dashboard metrics directly from SQLite."""
        with self.db.connection(write=False) as conn:
            rows = conn.execute("SELECT status, COUNT(*) FROM inquiries GROUP BY status").fetchall()

        total = pending = confirmed = contacted = archived = 0
        for row in rows:
            stat_name = str(row[0]).strip().lower()
            cnt = int(row[1])
            total += cnt
            if "pending" in stat_name:
                pending += cnt
            elif "confirm" in stat_name:
                confirmed += cnt
            elif "contact" in stat_name:
                contacted += cnt
            elif "archiv" in stat_name:
                archived += cnt

        return {
            "total": total,
            "pending": pending,
            "confirmed": confirmed,
            "contacted": contacted,
            "archived": archived,
        }

    def get_analytics(
        self,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Calculates complete global inquiry analytics from SQLite (never truncated by pagination)."""
        where_sql, params = self._build_filter_clause(
            date_from=date_from,
            date_to=date_to,
        )

        with self.db.connection(write=False) as conn:
            status_rows = conn.execute(
                f"SELECT LOWER(TRIM(status)) AS st, COUNT(*) AS cnt FROM inquiries{where_sql} GROUP BY LOWER(TRIM(status))",
                params,
            ).fetchall()

            room_rows = conn.execute(
                f"""
                SELECT
                    LOWER(TRIM(COALESCE(NULLIF(room_id, ''), 'unspecified'))) AS rk,
                    COUNT(*) AS cnt
                FROM inquiries{where_sql}
                GROUP BY rk
                ORDER BY cnt DESC, rk ASC
                """,
                params,
            ).fetchall()

            type_rows = conn.execute(
                f"""
                SELECT
                    COALESCE(NULLIF(TRIM(inquiry_type), ''), 'General') AS itype,
                    COUNT(*) AS cnt
                FROM inquiries{where_sql}
                GROUP BY LOWER(TRIM(COALESCE(NULLIF(inquiry_type, ''), 'General')))
                ORDER BY cnt DESC, itype ASC
                """,
                params,
            ).fetchall()

            trend_rows = conn.execute(
                f"""
                SELECT
                    SUBSTR(received_at, 1, 10) AS day,
                    COUNT(*) AS total,
                    SUM(CASE WHEN LOWER(status) LIKE '%pending%' THEN 1 ELSE 0 END) AS pending,
                    SUM(CASE WHEN LOWER(status) LIKE '%contact%' THEN 1 ELSE 0 END) AS contacted,
                    SUM(CASE WHEN LOWER(status) LIKE '%confirm%' THEN 1 ELSE 0 END) AS confirmed,
                    SUM(CASE WHEN LOWER(status) LIKE '%archiv%' THEN 1 ELSE 0 END) AS archived
                FROM inquiries{where_sql}
                GROUP BY day
                ORDER BY day ASC
                """,
                params,
            ).fetchall()

        total = sum(int(r["cnt"] or 0) for r in status_rows)
        bucket_counts = {"pending": 0, "contacted": 0, "confirmed": 0, "archived": 0, "other": 0}
        for r in status_rows:
            stat_name = str(r["st"] or "")
            cnt = int(r["cnt"] or 0)
            if "pending" in stat_name:
                bucket_counts["pending"] += cnt
            elif "contact" in stat_name:
                bucket_counts["contacted"] += cnt
            elif "confirm" in stat_name:
                bucket_counts["confirmed"] += cnt
            elif "archiv" in stat_name:
                bucket_counts["archived"] += cnt
            else:
                bucket_counts["other"] += cnt

        def _pct(count: int) -> float:
            return round((count / total) * 100.0, 1) if total > 0 else 0.0

        status_distribution = [
            {"key": "pending", "label": "Pending", "count": bucket_counts["pending"], "percentage": _pct(bucket_counts["pending"])},
            {"key": "contacted", "label": "Contacted", "count": bucket_counts["contacted"], "percentage": _pct(bucket_counts["contacted"])},
            {"key": "confirmed", "label": "Confirmed Inquiry", "count": bucket_counts["confirmed"], "percentage": _pct(bucket_counts["confirmed"])},
            {"key": "archived", "label": "Archived", "count": bucket_counts["archived"], "percentage": _pct(bucket_counts["archived"])},
        ]
        if bucket_counts["other"] > 0:
            status_distribution.append(
                {"key": "other", "label": "Other", "count": bucket_counts["other"], "percentage": _pct(bucket_counts["other"])}
            )

        room_label_overrides = {
            "standard-room": "Standard Room",
            "deluxe-room": "Deluxe Room",
            "premium-room": "Premium Room",
            "executive-suite": "Executive Suite",
            "luxury-suite": "Luxury Suite",
            "grand-suite": "Grand Suite",
            "family-room": "Family Room",
            "event-venue": "Events & Banquets",
            "general": "General / Concierge",
            "unspecified": "Unspecified",
        }
        room_distribution = [
            {
                "roomId": str(r["rk"]),
                "label": room_label_overrides.get(
                    str(r["rk"]), str(r["rk"]).replace("-", " ").title()
                ),
                "count": int(r["cnt"] or 0),
                "percentage": _pct(int(r["cnt"] or 0)),
            }
            for r in room_rows
        ]

        inquiry_type_distribution = [
            {
                "inquiryType": str(r["itype"]),
                "count": int(r["cnt"] or 0),
                "percentage": _pct(int(r["cnt"] or 0)),
            }
            for r in type_rows
        ]

        daily_trends = [
            {
                "date": str(tr["day"]),
                "total": int(tr["total"] or 0),
                "pending": int(tr["pending"] or 0),
                "contacted": int(tr["contacted"] or 0),
                "confirmed": int(tr["confirmed"] or 0),
                "archived": int(tr["archived"] or 0),
            }
            for tr in trend_rows
            if tr["day"]
        ]

        return {
            "totalInquiries": total,
            "dateRange": {"dateFrom": date_from, "dateTo": date_to},
            "statusDistribution": status_distribution,
            "roomDistribution": room_distribution,
            "inquiryTypeDistribution": inquiry_type_distribution,
            "dailyTrends": daily_trends,
        }


def get_inquiry_repository() -> InquiryRepository:
    """Returns an InquiryRepository backed by the active DatabaseManager."""
    return InquiryRepository(db_manager=get_database_manager())
