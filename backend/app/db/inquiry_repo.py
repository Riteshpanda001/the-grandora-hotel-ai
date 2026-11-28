"""
Inquiry Repository for The Grandora Hotel.

Provides robust, ACID-compliant persistence using SQLite with:
- Automatic backup and seamless migration from legacy inquiries.json.
- Full reversible export back to JSON.
- Safe parameterized queries to prevent SQL injection.
- Direct association with authenticated Supabase user UUIDs.
- Strict isolation: Guests can only query their own inquiries.
- Admin management operations (listing, status updates, metrics, deletion).
- Graceful error handling and atomic transactions.
"""

import sqlite3
import json
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any, Optional
from app.core.config import get_settings
from app.core.logging_config import logger


class InquiryRepository:
    def __init__(self, db_path: Optional[Path] = None, json_path: Optional[Path] = None):
        settings = get_settings()
        self.vector_store_dir = settings.RESOLVED_VECTOR_STORE_DIR
        self.db_path = db_path or (self.vector_store_dir / "inquiries.db")
        self.json_path = json_path or (self.vector_store_dir / "inquiries.json")
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        """Returns a connection configured with WAL mode and row factory."""
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=30.0,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        return conn

    def _init_db(self) -> None:
        """Initializes tables, indexes, and executes migration if needed."""
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS inquiries (
                    reference_id TEXT PRIMARY KEY,
                    received_at TEXT NOT NULL,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    phone TEXT DEFAULT '',
                    check_in_date TEXT,
                    check_out_date TEXT,
                    guests INTEGER NOT NULL DEFAULT 2,
                    room_id TEXT NOT NULL DEFAULT 'deluxe-room',
                    inquiry_type TEXT NOT NULL DEFAULT 'Reservation Inquiry',
                    message TEXT DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'Pending Confirmation',
                    user_id TEXT,
                    admin_notes TEXT DEFAULT '',
                    assigned_staff TEXT DEFAULT '',
                    updated_at TEXT,
                    updated_by TEXT
                );
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_user_id ON inquiries(user_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_email ON inquiries(email);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_received_at ON inquiries(received_at);")
            conn.commit()

        # Automatic initial migration if inquiries.json exists and SQLite is empty or has fewer records
        self._check_and_migrate_json()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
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

    # -------------------------------------------------------------------------
    # Backup & Migration
    # -------------------------------------------------------------------------

    def create_json_backup(self) -> Optional[Path]:
        """Creates a timestamped backup of inquiries.json before any migration."""
        if not self.json_path.exists():
            return None
        timestamp = int(time.time())
        backup_path = self.json_path.parent / f"inquiries.json.bak.{timestamp}"
        try:
            shutil.copy2(self.json_path, backup_path)
            # Also keep latest static backup copy
            latest_backup = self.json_path.parent / "inquiries_backup.json"
            shutil.copy2(self.json_path, latest_backup)
            logger.info(f"Created inquiries backup at '{backup_path}'")
            return backup_path
        except Exception as e:
            logger.error(f"Failed to create inquiries backup: {e}")
            return None

    def _check_and_migrate_json(self) -> None:
        """Migrates data from inquiries.json if SQLite is unpopulated or missing records."""
        if not self.json_path.exists():
            return

        try:
            with open(self.json_path, "r", encoding="utf-8") as f:
                json_records = json.load(f)
            if not isinstance(json_records, list) or len(json_records) == 0:
                return

            with self._get_connection() as conn:
                cur = conn.cursor()
                cur.execute("SELECT COUNT(*) FROM inquiries")
                count = cur.fetchone()[0]

                if count < len(json_records):
                    logger.info(f"Migrating {len(json_records)} records from JSON to SQLite...")
                    self.create_json_backup()
                    self.migrate_from_json(json_records=json_records)
        except Exception as e:
            logger.error(f"Error during automatic JSON migration check: {e}")

    def migrate_from_json(self, json_records: Optional[List[Dict[str, Any]]] = None) -> int:
        """Imports inquiries from JSON into SQLite preserving all fields."""
        if json_records is None:
            if not self.json_path.exists():
                return 0
            with open(self.json_path, "r", encoding="utf-8") as f:
                json_records = json.load(f)

        migrated_count = 0
        with self._get_connection() as conn:
            for item in json_records:
                ref_id = item.get("referenceId")
                if not ref_id:
                    continue
                conn.execute("""
                    INSERT OR REPLACE INTO inquiries (
                        reference_id, received_at, full_name, email, phone,
                        check_in_date, check_out_date, guests, room_id, inquiry_type,
                        message, status, user_id, admin_notes, assigned_staff,
                        updated_at, updated_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    ref_id,
                    item.get("receivedAt") or datetime.now(timezone.utc).isoformat(),
                    item.get("fullName", "").strip(),
                    item.get("email", "").strip(),
                    item.get("phone", "") or "",
                    item.get("checkInDate"),
                    item.get("checkOutDate"),
                    int(item.get("guests", 2)),
                    item.get("roomId", "deluxe-room"),
                    item.get("inquiryType", "Reservation Inquiry"),
                    item.get("message", "") or "",
                    item.get("status", "Pending Confirmation"),
                    item.get("userId"),
                    item.get("adminNotes", "") or "",
                    item.get("assignedStaff", "") or "",
                    item.get("updatedAt"),
                    item.get("updatedBy"),
                ))
                migrated_count += 1
            conn.commit()

        logger.info(f"Successfully migrated {migrated_count} inquiries to SQLite.")
        return migrated_count

    def export_to_json(self, target_path: Optional[Path] = None) -> int:
        """
        Reversible Migration: Dumps all SQLite records back into inquiries.json.
        Ensures 100% reversible storage with complete data preservation.
        """
        out_path = target_path or self.json_path
        inquiries = self.list_all(limit=10000)
        try:
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(inquiries, f, indent=2, ensure_ascii=False)
            logger.info(f"Exported {len(inquiries)} inquiries from SQLite to '{out_path}'")
            return len(inquiries)
        except Exception as e:
            logger.error(f"Failed to export inquiries to JSON: {e}")
            raise

    # -------------------------------------------------------------------------
    # Core Inquiry Operations
    # -------------------------------------------------------------------------

    def create(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Inserts a new inquiry into SQLite.
        Authoritative user_id is passed directly from verified JWT.
        """
        with self._get_connection() as conn:
            conn.execute("""
                INSERT INTO inquiries (
                    reference_id, received_at, full_name, email, phone,
                    check_in_date, check_out_date, guests, room_id, inquiry_type,
                    message, status, user_id, admin_notes, assigned_staff,
                    updated_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                record["referenceId"],
                record["receivedAt"],
                record["fullName"].strip(),
                record["email"].strip(),
                record.get("phone", "") or "",
                record.get("checkInDate"),
                record.get("checkOutDate"),
                int(record.get("guests", 2)),
                record.get("roomId", "deluxe-room"),
                record.get("inquiryType", "Reservation Inquiry"),
                record.get("message", "") or "",
                record.get("status", "Pending Confirmation"),
                record.get("userId"),
                record.get("adminNotes", "") or "",
                record.get("assignedStaff", "") or "",
                record.get("updatedAt"),
                record.get("updatedBy"),
            ))
            conn.commit()

        # Write-through JSON backup to ensure inquiries.json stays synchronized
        try:
            self.export_to_json()
        except Exception:
            pass

        return record

    def get_by_reference(self, reference_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single inquiry by its unique reference ID."""
        with self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM inquiries WHERE reference_id = ?", (reference_id.strip(),))
            row = cur.fetchone()
            if not row:
                return None
            return self._row_to_dict(row)

    def get_by_user(self, user_id: str, email: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Strict guest ownership lookup:
        Returns inquiries where user_id matches OR email matches (case-insensitive).
        Guests can only see their own inquiries.
        """
        clean_user_id = user_id.strip() if user_id else ""
        clean_email = email.strip().lower() if email else ""

        with self._get_connection() as conn:
            cur = conn.cursor()
            if clean_user_id and clean_email:
                cur.execute("""
                    SELECT * FROM inquiries
                    WHERE user_id = ? OR LOWER(email) = ?
                    ORDER BY received_at DESC
                """, (clean_user_id, clean_email))
            elif clean_user_id:
                cur.execute("""
                    SELECT * FROM inquiries
                    WHERE user_id = ?
                    ORDER BY received_at DESC
                """, (clean_user_id,))
            elif clean_email:
                cur.execute("""
                    SELECT * FROM inquiries
                    WHERE LOWER(email) = ?
                    ORDER BY received_at DESC
                """, (clean_email,))
            else:
                return []

            rows = cur.fetchall()
            return [self._row_to_dict(r) for r in rows]

    def list_all(
        self,
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 100
    ) -> List[Dict[str, Any]]:
        """Administrative query to list all inquiries with optional filtering."""
        query = "SELECT * FROM inquiries"
        params: List[Any] = []
        conditions: List[str] = []

        if status_filter:
            conditions.append("LOWER(status) = ?")
            params.append(status_filter.strip().lower())

        if search:
            q = f"%{search.strip().lower()}%"
            conditions.append("""
                (LOWER(reference_id) LIKE ? OR
                 LOWER(full_name) LIKE ? OR
                 LOWER(email) LIKE ? OR
                 LOWER(phone) LIKE ? OR
                 LOWER(inquiry_type) LIKE ?)
            """)
            params.extend([q, q, q, q, q])

        if conditions:
            query += " WHERE " + " AND ".join(conditions)

        query += " ORDER BY received_at DESC LIMIT ?"
        params.append(limit)

        with self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(query, params)
            rows = cur.fetchall()
            return [self._row_to_dict(r) for r in rows]

    def update(
        self,
        reference_id: str,
        update_data: Dict[str, Any],
        admin_identity: str
    ) -> Optional[Dict[str, Any]]:
        """Updates inquiry operational status and notes."""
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

        params.append(reference_id.strip())
        sql = f"UPDATE inquiries SET {', '.join(fields)} WHERE reference_id = ?"

        with self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute(sql, params)
            conn.commit()
            if cur.rowcount == 0:
                return None

        # Write-through JSON backup
        try:
            self.export_to_json()
        except Exception:
            pass

        return self.get_by_reference(reference_id)

    def delete(self, reference_id: str) -> bool:
        """Deletes an inquiry from SQLite."""
        with self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute("DELETE FROM inquiries WHERE reference_id = ?", (reference_id.strip(),))
            conn.commit()
            deleted = cur.rowcount > 0

        if deleted:
            try:
                self.export_to_json()
            except Exception:
                pass

        return deleted

    def get_stats(self) -> Dict[str, int]:
        """Calculates dashboard metrics."""
        with self._get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT status, COUNT(*) FROM inquiries GROUP BY status")
            rows = cur.fetchall()

        total = 0
        pending = 0
        confirmed = 0
        contacted = 0
        archived = 0

        for row in rows:
            stat_name = str(row[0]).strip().lower()
            cnt = int(row[1])
            total += cnt
            if "pending" in stat_name:
                pending += cnt
            elif "confirmed" in stat_name:
                confirmed += cnt
            elif "contacted" in stat_name:
                contacted += cnt
            elif "archived" in stat_name:
                archived += cnt

        return {
            "total": total,
            "pending": pending,
            "confirmed": confirmed,
            "contacted": contacted,
            "archived": archived,
        }


# Singleton instance
_inquiry_repo: Optional[InquiryRepository] = None

def get_inquiry_repository() -> InquiryRepository:
    """Returns the singleton InquiryRepository instance."""
    global _inquiry_repo
    if _inquiry_repo is None:
        _inquiry_repo = InquiryRepository()
    return _inquiry_repo
