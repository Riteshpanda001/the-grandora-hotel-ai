"""
Authoritative SQLite Database Manager for The Grandora Hotel.

Separates relational database persistence (`backend/data/grandora.db`) from the
RAG vector index (`backend/vector_store/`).
Provides:
- Reentrant write-lock serialization across all write connections, migrations, and backups.
- Reader-drain condition gate preventing backup restoration from racing active readers or writers.
- WAL mode configured once on initialization, plus per-connection foreign keys & busy timeout.
- Explicit atomic transaction management (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`).
- Versioned, idempotent, one-time migrations recorded in `schema_migrations`.
- Safe atomic SQLite backup and validated restoration (integrity, FK, schema, WAL sidecars).
"""

import hashlib
import json
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Generator, Optional

from app.core.config import get_settings
from app.core.logging_config import logger


CURRENT_SCHEMA_VERSION = 7
REQUIRED_GRANDORA_TABLES = {
    "schema_migrations",
    "inquiries",
    "feedback",
    "chat_sessions",
    "chat_messages",
    "audit_logs",
}


class DatabaseManager:
    """Thread-safe SQLite database manager with versioned migrations and backups."""

    def __init__(self, db_path: Optional[Path] = None):
        settings = get_settings()
        self.base_dir = settings.BASE_DIR
        self.data_dir = settings.RESOLVED_DATA_DIR
        self.vector_store_dir = settings.RESOLVED_VECTOR_STORE_DIR
        self.db_path = Path(db_path) if db_path else settings.RESOLVED_DB_PATH
        self._write_lock = threading.RLock()
        self._rw_cond = threading.Condition(threading.Lock())
        self._active_readers = 0
        self._restoring = False
        self._restoring_thread_id: Optional[int] = None
        self._initialized = False
        self.initialize()

    @contextmanager
    def connection(self, write: bool = False) -> Generator[sqlite3.Connection, None, None]:
        """Context manager yielding a properly configured SQLite connection."""
        reader_registered = False
        write_acquired = False
        conn: Optional[sqlite3.Connection] = None
        try:
            current_tid = threading.get_ident()
            if write:
                self._write_lock.acquire()
                write_acquired = True
                with self._rw_cond:
                    while self._restoring and self._restoring_thread_id != current_tid:
                        self._rw_cond.wait(timeout=30.0)
            else:
                with self._rw_cond:
                    while self._restoring and self._restoring_thread_id != current_tid:
                        self._rw_cond.wait(timeout=30.0)
                    self._active_readers += 1
                    reader_registered = True

            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(self.db_path),
                timeout=30.0,
                isolation_level=None,  # Explicit transaction control
                check_same_thread=False,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys=ON;")
            conn.execute("PRAGMA busy_timeout=30000;")
            if write:
                conn.execute("BEGIN IMMEDIATE;")
            yield conn
            if write:
                conn.execute("COMMIT;")
        except Exception:
            if write and conn is not None:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
            raise
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
            if reader_registered:
                with self._rw_cond:
                    self._active_readers = max(0, self._active_readers - 1)
                    if self._active_readers == 0:
                        self._rw_cond.notify_all()
            if write_acquired:
                self._write_lock.release()

    def initialize(self) -> None:
        """Configures WAL mode once and runs schema setup + one-time versioned migrations."""
        with self._write_lock:
            if self._initialized and self.db_path.exists():
                return

            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            wal_conn = sqlite3.connect(str(self.db_path), timeout=30.0)
            try:
                wal_conn.execute("PRAGMA journal_mode=WAL;")
                wal_conn.execute("PRAGMA synchronous=NORMAL;")
                wal_conn.execute("PRAGMA busy_timeout=30000;")
            finally:
                wal_conn.close()

            with self.connection(write=True) as conn:
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS schema_migrations (
                        version INTEGER PRIMARY KEY,
                        name TEXT NOT NULL,
                        applied_at TEXT NOT NULL
                    );
                """)

                applied = {
                    int(row[0])
                    for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
                }

                if 1 not in applied:
                    self._migration_v1_core_schema(conn)
                    self._record_migration(conn, 1, "core_schema_inquiries_feedback_chat_audit")

                if 2 not in applied:
                    self._migration_v2_import_legacy_inquiries(conn)
                    self._record_migration(conn, 2, "one_time_import_legacy_inquiries")

                if 3 not in applied:
                    self._migration_v3_import_legacy_feedback(conn)
                    self._record_migration(conn, 3, "one_time_import_legacy_feedback")

                if 4 not in applied:
                    self._migration_v4_expand_event_guest_limit(conn)
                    self._record_migration(conn, 4, "expand_inquiries_guests_check_for_events")

                if 5 not in applied:
                    self._migration_v5_security_hardening_columns(conn)
                    self._record_migration(conn, 5, "add_claim_token_anon_token_and_session_deleted_at")

                if 6 not in applied:
                    self._migration_v6_repair_orphan_chat_sessions(conn)
                    self._record_migration(conn, 6, "repair_orphan_chat_sessions_preserve_history")

                if 7 not in applied:
                    self._migration_v7_notification_dispatches(conn)
                    self._record_migration(conn, 7, "durable_notification_dedup_table")

            self._initialized = True

    @staticmethod
    def _record_migration(conn: sqlite3.Connection, version: int, name: str) -> None:
        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (version, name, datetime.now(timezone.utc).isoformat()),
        )

    @staticmethod
    def _create_inquiry_indexes(conn: sqlite3.Connection) -> None:
        conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_user_id ON inquiries(user_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_email ON inquiries(email);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_received_at ON inquiries(received_at DESC);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_inquiries_room_id ON inquiries(room_id);")

    @staticmethod
    def _migration_v1_core_schema(conn: sqlite3.Connection) -> None:
        """Creates all core tables with constraints and indexes."""
        conn.execute("""
            CREATE TABLE IF NOT EXISTS inquiries (
                reference_id TEXT PRIMARY KEY,
                received_at TEXT NOT NULL,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                check_in_date TEXT,
                check_out_date TEXT,
                guests INTEGER NOT NULL DEFAULT 2 CHECK (guests >= 1 AND guests <= 200),
                room_id TEXT NOT NULL DEFAULT 'deluxe-room',
                inquiry_type TEXT NOT NULL DEFAULT 'Reservation Inquiry',
                message TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Pending Confirmation',
                user_id TEXT,
                claim_token_hash TEXT,
                admin_notes TEXT NOT NULL DEFAULT '',
                assigned_staff TEXT NOT NULL DEFAULT '',
                updated_at TEXT,
                updated_by TEXT
            );
        """)
        DatabaseManager._create_inquiry_indexes(conn)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS feedback (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                message_id TEXT,
                rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
                comments TEXT NOT NULL DEFAULT '',
                user_id TEXT,
                submitted_at TEXT NOT NULL
            );
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_session_id ON feedback(session_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_submitted_at ON feedback(submitted_at DESC);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_feedback_rating ON feedback(rating);")

        conn.execute("""
            CREATE TABLE IF NOT EXISTS chat_sessions (
                session_id TEXT PRIMARY KEY,
                user_id TEXT,
                anon_token_hash TEXT,
                created_at TEXT NOT NULL,
                last_active_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                message_count INTEGER NOT NULL DEFAULT 0 CHECK (message_count >= 0),
                deleted_at TEXT
            );
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_id ON chat_sessions(user_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_chat_sessions_expires_at ON chat_sessions(expires_at);")

        conn.execute("""
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
                content TEXT NOT NULL,
                sources_json TEXT NOT NULL DEFAULT '[]',
                model_used TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES chat_sessions(session_id) ON DELETE CASCADE
            );
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created ON chat_messages(session_id, id);")

        conn.execute("""
            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_type TEXT NOT NULL,
                actor_id TEXT,
                actor_role TEXT,
                target_type TEXT,
                target_id TEXT,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            );
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_logs_event_time ON audit_logs(event_type, created_at DESC);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, target_id);")

    @staticmethod
    def _migration_v4_expand_event_guest_limit(conn: sqlite3.Connection) -> None:
        """
        Safely upgrades existing v1-v3 `inquiries` table CHECK constraint from `guests <= 20`
        to `guests <= 200` (matching documented Grand Banquet Hall capacity) while preserving 100% of rows.
        """
        row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='inquiries'"
        ).fetchone()
        if not row or "guests <= 200" in (row[0] or ""):
            return

        conn.execute("DROP TABLE IF EXISTS inquiries_v4_tmp;")
        conn.execute("""
            CREATE TABLE inquiries_v4_tmp (
                reference_id TEXT PRIMARY KEY,
                received_at TEXT NOT NULL,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                check_in_date TEXT,
                check_out_date TEXT,
                guests INTEGER NOT NULL DEFAULT 2 CHECK (guests >= 1 AND guests <= 200),
                room_id TEXT NOT NULL DEFAULT 'deluxe-room',
                inquiry_type TEXT NOT NULL DEFAULT 'Reservation Inquiry',
                message TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Pending Confirmation',
                user_id TEXT,
                admin_notes TEXT NOT NULL DEFAULT '',
                assigned_staff TEXT NOT NULL DEFAULT '',
                updated_at TEXT,
                updated_by TEXT
            );
        """)
        conn.execute("""
            INSERT INTO inquiries_v4_tmp (
                reference_id, received_at, full_name, email, phone,
                check_in_date, check_out_date, guests, room_id, inquiry_type,
                message, status, user_id, admin_notes, assigned_staff,
                updated_at, updated_by
            )
            SELECT
                reference_id, received_at, full_name, email, phone,
                check_in_date, check_out_date, guests, room_id, inquiry_type,
                message, status, user_id, admin_notes, assigned_staff,
                updated_at, updated_by
            FROM inquiries;
        """)
        conn.execute("DROP TABLE inquiries;")
        conn.execute("ALTER TABLE inquiries_v4_tmp RENAME TO inquiries;")
        DatabaseManager._create_inquiry_indexes(conn)

    @staticmethod
    def _migration_v5_security_hardening_columns(conn: sqlite3.Connection) -> None:
        """Non-destructively adds claim_token_hash, anon_token_hash, and deleted_at columns."""
        inquiry_cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(inquiries)").fetchall()}
        if "claim_token_hash" not in inquiry_cols:
            conn.execute("ALTER TABLE inquiries ADD COLUMN claim_token_hash TEXT;")

        session_cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(chat_sessions)").fetchall()}
        if "anon_token_hash" not in session_cols:
            conn.execute("ALTER TABLE chat_sessions ADD COLUMN anon_token_hash TEXT;")
        if "deleted_at" not in session_cols:
            conn.execute("ALTER TABLE chat_sessions ADD COLUMN deleted_at TEXT;")

    @staticmethod
    def _migration_v6_repair_orphan_chat_sessions(conn: sqlite3.Connection) -> None:
        """
        Preserves historical chat_messages orphaned prior to per-connection FK enforcement
        by creating locked, tombstoned parent chat_sessions records so PRAGMA foreign_key_check
        and backup validation succeed cleanly without losing historical messages.
        """
        orphan_rows = conn.execute("""
            SELECT DISTINCT m.session_id, MIN(m.created_at) AS first_at, MAX(m.created_at) AS last_at, COUNT(*) AS msg_count
            FROM chat_messages m
            LEFT JOIN chat_sessions s ON s.session_id = m.session_id
            WHERE s.session_id IS NULL
            GROUP BY m.session_id
        """).fetchall()
        now_iso = datetime.now(timezone.utc).isoformat()
        for row in orphan_rows:
            sid = str(row[0])
            created_at = str(row[1] or now_iso)
            last_active_at = str(row[2] or created_at)
            msg_count = int(row[3] or 0)
            locked_hash = hashlib.sha256(f"archived-orphan:{sid}".encode("utf-8")).hexdigest()
            conn.execute(
                """
                INSERT INTO chat_sessions (
                    session_id, user_id, anon_token_hash, created_at, last_active_at, expires_at, message_count, deleted_at
                ) VALUES (?, NULL, ?, ?, ?, '2099-12-31T23:59:59+00:00', ?, ?)
                """,
                (sid, locked_hash, created_at, last_active_at, msg_count, now_iso),
            )

    @staticmethod
    def _migration_v7_notification_dispatches(conn: sqlite3.Connection) -> None:
        """
        Adds durable notification_dispatches table so email notification deduplication
        survives application restarts and prevents duplicate delivery under concurrency.
        """
        conn.execute("""
            CREATE TABLE IF NOT EXISTS notification_dispatches (
                dispatch_key TEXT PRIMARY KEY,
                reference_id TEXT NOT NULL,
                channel TEXT NOT NULL,
                status_label TEXT NOT NULL DEFAULT '',
                recipient_email TEXT NOT NULL DEFAULT '',
                outcome TEXT NOT NULL DEFAULT 'reserved',
                created_at TEXT NOT NULL
            );
        """)
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_notification_dispatches_ref ON notification_dispatches(reference_id, created_at DESC);"
        )

    def _migration_v2_import_legacy_inquiries(self, conn: sqlite3.Connection) -> None:
        """
        One-time migration importing legacy inquiries from legacy DB/JSON into SQLite.
        Only runs for default production DB path to avoid leaking live data into isolated test DBs.
        """
        settings = get_settings()
        if self.db_path.resolve() != settings.RESOLVED_DB_PATH.resolve():
            return

        imported_total = 0

        legacy_db = self.vector_store_dir / "inquiries.db"
        if legacy_db.exists() and legacy_db.resolve() != self.db_path.resolve():
            try:
                old_conn = sqlite3.connect(str(legacy_db), timeout=10.0)
                old_conn.row_factory = sqlite3.Row
                try:
                    has_table = old_conn.execute(
                        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='inquiries'"
                    ).fetchone()
                    if has_table:
                        rows = old_conn.execute("SELECT * FROM inquiries").fetchall()
                        for r in rows:
                            try:
                                guest_val = int(r["guests"]) if r["guests"] is not None else 2
                            except (TypeError, ValueError):
                                guest_val = 2
                            guest_val = max(1, min(200, guest_val))
                            cur = conn.execute("""
                                INSERT OR IGNORE INTO inquiries (
                                    reference_id, received_at, full_name, email, phone,
                                    check_in_date, check_out_date, guests, room_id, inquiry_type,
                                    message, status, user_id, admin_notes, assigned_staff,
                                    updated_at, updated_by
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """, (
                                r["reference_id"],
                                r["received_at"],
                                r["full_name"],
                                r["email"],
                                r["phone"] or "",
                                r["check_in_date"],
                                r["check_out_date"],
                                guest_val,
                                r["room_id"] or "deluxe-room",
                                r["inquiry_type"] or "Reservation Inquiry",
                                r["message"] or "",
                                r["status"] or "Pending Confirmation",
                                r["user_id"],
                                r["admin_notes"] or "",
                                r["assigned_staff"] or "",
                                r["updated_at"],
                                r["updated_by"],
                            ))
                            imported_total += cur.rowcount
                finally:
                    old_conn.close()
            except Exception as e:
                logger.warning(f"Legacy SQLite import skipped/partial due to error: {e}")

        for json_file in [self.data_dir / "inquiries.json", self.vector_store_dir / "inquiries.json"]:
            if not json_file.exists():
                continue
            try:
                records = json.loads(json_file.read_text(encoding="utf-8"))
                if not isinstance(records, list):
                    continue
                for item in records:
                    if not isinstance(item, dict):
                        continue
                    ref_id = item.get("referenceId")
                    if not ref_id:
                        continue
                    try:
                        raw_g = item.get("guests")
                        guest_val = int(raw_g) if raw_g is not None and not isinstance(raw_g, bool) else 2
                    except (TypeError, ValueError):
                        guest_val = 2
                    guest_val = max(1, min(200, guest_val))
                    cur = conn.execute("""
                        INSERT OR IGNORE INTO inquiries (
                            reference_id, received_at, full_name, email, phone,
                            check_in_date, check_out_date, guests, room_id, inquiry_type,
                            message, status, user_id, admin_notes, assigned_staff,
                            updated_at, updated_by
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        str(ref_id).strip(),
                        item.get("receivedAt") or datetime.now(timezone.utc).isoformat(),
                        str(item.get("fullName", "")).strip() or "Guest",
                        str(item.get("email", "")).strip() or "unknown@example.invalid",
                        str(item.get("phone") or ""),
                        item.get("checkInDate"),
                        item.get("checkOutDate"),
                        guest_val,
                        item.get("roomId") or "deluxe-room",
                        item.get("inquiryType") or "Reservation Inquiry",
                        str(item.get("message") or ""),
                        item.get("status") or "Pending Confirmation",
                        item.get("userId"),
                        str(item.get("adminNotes") or ""),
                        str(item.get("assignedStaff") or ""),
                        item.get("updatedAt"),
                        item.get("updatedBy"),
                    ))
                    imported_total += cur.rowcount
            except Exception as e:
                logger.warning(f"Legacy JSON inquiry import skipped for '{json_file.name}': {e}")

        if imported_total > 0:
            logger.info(f"Migration v2 imported {imported_total} legacy inquiry records into '{self.db_path.name}'.")

    def _migration_v3_import_legacy_feedback(self, conn: sqlite3.Connection) -> None:
        """One-time migration importing legacy guest_feedback.json records into SQLite feedback table."""
        settings = get_settings()
        if self.db_path.resolve() != settings.RESOLVED_DB_PATH.resolve():
            return

        imported_total = 0
        for json_file in [self.data_dir / "guest_feedback.json", self.vector_store_dir / "guest_feedback.json"]:
            if not json_file.exists():
                continue
            try:
                records = json.loads(json_file.read_text(encoding="utf-8"))
                if not isinstance(records, list):
                    continue
                for item in records:
                    if not isinstance(item, dict):
                        continue
                    fb_id = item.get("id")
                    if not fb_id:
                        continue
                    rating = max(1, min(5, int(item.get("rating") or 5)))
                    cur = conn.execute("""
                        INSERT OR IGNORE INTO feedback (
                            id, session_id, message_id, rating, comments, user_id, submitted_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, (
                        str(fb_id),
                        str(item.get("session_id") or "legacy_session"),
                        item.get("message_id"),
                        rating,
                        str(item.get("comments") or ""),
                        item.get("user_id"),
                        item.get("submitted_at") or datetime.now(timezone.utc).isoformat(),
                    ))
                    imported_total += cur.rowcount
            except Exception as e:
                logger.warning(f"Legacy feedback import skipped for '{json_file.name}': {e}")

        if imported_total > 0:
            logger.info(f"Migration v3 imported {imported_total} legacy feedback records into '{self.db_path.name}'.")

    def _default_backups_dir(self) -> Path:
        """
        Resolves backup directory alongside custom/test databases so test runs
        never pollute `backend/data/backups/`, while live DB backups use `data_dir/backups`.
        """
        settings = get_settings()
        if self.db_path.resolve() != settings.RESOLVED_DB_PATH.resolve():
            return self.db_path.parent / "backups"
        return self.data_dir / "backups"

    def create_backup(self, target_dir: Optional[Path] = None) -> Path:
        """Creates an atomic online SQLite backup copy using sqlite3.Connection.backup()."""
        backup_dir = target_dir or self._default_backups_dir()
        backup_dir.mkdir(parents=True, exist_ok=True)
        timestamp = int(time.time())
        backup_path = backup_dir / f"grandora.db.bak.{timestamp}"

        with self._write_lock:
            src_conn = sqlite3.connect(str(self.db_path), timeout=30.0)
            dst_conn = sqlite3.connect(str(backup_path), timeout=30.0)
            try:
                src_conn.backup(dst_conn)
            finally:
                dst_conn.close()
                src_conn.close()

        logger.info(f"Created atomic SQLite backup at '{backup_path}'")
        return backup_path

    @staticmethod
    def _validate_backup_database(backup_path: Path) -> int:
        """
        Validates that a backup file is a non-corrupted SQLite database containing all required
        Grandora Hotel tables, valid foreign-key integrity, and a compatible schema version.
        """
        if not backup_path.exists() or not backup_path.is_file():
            raise FileNotFoundError(f"Backup file not found: {backup_path}")
        if backup_path.stat().st_size == 0:
            raise ValueError(f"Backup file is empty: {backup_path}")

        src_conn: Optional[sqlite3.Connection] = None
        try:
            src_conn = sqlite3.connect(str(backup_path), timeout=30.0)
            integrity = src_conn.execute("PRAGMA integrity_check;").fetchone()
            if not integrity or str(integrity[0]).lower() != "ok":
                raise RuntimeError("Backup file failed SQLite integrity check.")

            tables = {
                str(row[0])
                for row in src_conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            missing = REQUIRED_GRANDORA_TABLES - tables
            if missing:
                raise ValueError(
                    f"Backup is not a valid Grandora database; missing required tables: {sorted(missing)}"
                )

            fk_violations = src_conn.execute("PRAGMA foreign_key_check;").fetchall()
            if fk_violations:
                raise ValueError(f"Backup failed foreign-key integrity check ({len(fk_violations)} violations).")

            version_row = src_conn.execute(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations"
            ).fetchone()
            version = int(version_row[0]) if version_row else 0
            if version < 1 or version > CURRENT_SCHEMA_VERSION:
                raise ValueError(
                    f"Unsupported backup schema version v{version} (expected 1..{CURRENT_SCHEMA_VERSION})."
                )
            return version
        except sqlite3.DatabaseError as exc:
            raise ValueError(f"Corrupted or invalid SQLite backup file: {exc}") from exc
        finally:
            if src_conn is not None:
                try:
                    src_conn.close()
                except Exception:
                    pass

    def _cleanup_wal_sidecars(self) -> None:
        """Removes stale -wal and -shm sidecar files safely while readers/writers are drained."""
        for suffix in ("-wal", "-shm"):
            sidecar = Path(f"{self.db_path}{suffix}")
            if sidecar.exists():
                try:
                    sidecar.unlink()
                except OSError:
                    pass

    def restore_from_backup(self, backup_path: Path) -> None:
        """
        Restores SQLite database safely while holding _write_lock and draining active readers.
        Verifies integrity, foreign keys, required tables, and schema version before modifying live DB.
        Preserves a safety snapshot and reverts cleanly if restoration fails.
        """
        with self._write_lock:
            with self._rw_cond:
                self._restoring = True
                self._restoring_thread_id = threading.get_ident()
                while self._active_readers > 0:
                    self._rw_cond.wait(timeout=30.0)

            try:
                self._validate_backup_database(backup_path)

                safety_path: Optional[Path] = None
                if self.db_path.exists():
                    pre_restore_dir = self._default_backups_dir()
                    pre_restore_dir.mkdir(parents=True, exist_ok=True)
                    safety_path = pre_restore_dir / f"grandora.db.pre_restore.{int(time.time())}"
                    src_live = sqlite3.connect(str(self.db_path), timeout=30.0)
                    dst_safety = sqlite3.connect(str(safety_path), timeout=30.0)
                    try:
                        src_live.execute("PRAGMA wal_checkpoint(TRUNCATE);")
                        src_live.backup(dst_safety)
                    finally:
                        dst_safety.close()
                        src_live.close()

                src_backup = sqlite3.connect(str(backup_path), timeout=30.0)
                dst_live = sqlite3.connect(str(self.db_path), timeout=30.0)
                try:
                    src_backup.backup(dst_live)
                    dst_live.execute("PRAGMA wal_checkpoint(TRUNCATE);")
                    dst_live.execute("PRAGMA journal_mode=WAL;")
                    dst_live.execute("PRAGMA synchronous=NORMAL;")
                except Exception as exc:
                    logger.error(f"Database restore failed ({exc}); reverting to safety snapshot.")
                    if safety_path and safety_path.exists():
                        rollback_src = sqlite3.connect(str(safety_path), timeout=30.0)
                        try:
                            rollback_src.backup(dst_live)
                        finally:
                            rollback_src.close()
                    raise
                finally:
                    dst_live.close()
                    src_backup.close()

                self._cleanup_wal_sidecars()
                self._initialized = False
                self.initialize()
            finally:
                with self._rw_cond:
                    self._restoring = False
                    self._restoring_thread_id = None
                    self._rw_cond.notify_all()

        logger.info(f"Restored SQLite database cleanly from '{backup_path}'")

    def get_schema_version(self) -> int:
        with self.connection(write=False) as conn:
            row = conn.execute("SELECT COALESCE(MAX(version), 0) FROM schema_migrations").fetchone()
            return int(row[0]) if row else 0


_db_manager: Optional[DatabaseManager] = None
_db_lock = threading.Lock()


def get_database_manager() -> DatabaseManager:
    global _db_manager
    with _db_lock:
        if _db_manager is None:
            _db_manager = DatabaseManager()
        return _db_manager


def reset_database_manager(db_path: Optional[Path] = None) -> DatabaseManager:
    """Re-initializes the singleton DatabaseManager (used in isolated tests)."""
    global _db_manager
    with _db_lock:
        _db_manager = DatabaseManager(db_path=db_path)
        return _db_manager
