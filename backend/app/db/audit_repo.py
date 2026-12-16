"""
Audit Log Repository for operational accountability.
Records inquiry lifecycle events, feedback, knowledge base operations, and DB backups.
Never records or exposes passwords, API keys, JWTs, claim tokens, or sensitive paths.
"""

import csv
import io
import json
import re
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.db.database import DatabaseManager, get_database_manager
from app.core.logging_config import logger


_SENSITIVE_KEY_TERMS = (
    "password",
    "passcode",
    "secret",
    "token",
    "api_key",
    "apikey",
    "authorization",
    "jwt",
    "cookie",
    "credential",
    "private_key",
    "transcript",
    "conversation",
    "file_path",
    "filepath",
)

_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_audit_value(key: str, value: Any) -> Any:
    """Recursively redacts sensitive keys, tokens, and filesystem paths from audit details."""
    key_lower = key.lower()
    if any(term in key_lower for term in _SENSITIVE_KEY_TERMS):
        return "[REDACTED]"

    if isinstance(value, dict):
        return {str(k): sanitize_audit_value(str(k), v) for k, v in value.items()}

    if isinstance(value, list):
        return [sanitize_audit_value(key, item) for item in value[:50]]

    if isinstance(value, str):
        # Mask raw JWTs if accidentally logged inside arbitrary detail strings
        if value.startswith("eyJ") and value.count(".") == 2 and len(value) > 30:
            return "[REDACTED_JWT]"
        sanitized = re.sub(r"[A-Za-z]:\\[^\s'\"]+|/(?:[^\s'\"]+/)*[^\s'\"]+", "[path]", value)
        if len(sanitized) > 300:
            return sanitized[:297] + "..."
        return sanitized

    return value


def neutralize_csv_cell(value: Any) -> str:
    """Protects CSV exports from spreadsheet formula injection (=, +, -, @, tab, CR)."""
    text = "" if value is None else str(value)
    if not text:
        return ""
    stripped = text.lstrip(" ")
    if text[0] in _CSV_FORMULA_PREFIXES or (stripped and stripped[0] in _CSV_FORMULA_PREFIXES):
        return f"'{text}"
    return text


class AuditLogRepository:
    """Persistent, append-only / read-only operational audit log backed by SQLite."""

    def __init__(self, db: Optional[DatabaseManager] = None):
        self.db = db or get_database_manager()

    @staticmethod
    def _derive_outcome(event_type: str, details: Dict[str, Any]) -> str:
        raw_outcome = details.get("outcome")
        if isinstance(raw_outcome, str) and raw_outcome.strip():
            return raw_outcome.strip().lower()
        upper_evt = (event_type or "").upper()
        if "FAILED" in upper_evt or "ERROR" in upper_evt or "REJECTED" in upper_evt or details.get("error_type"):
            return "failed"
        if "SKIPPED" in upper_evt:
            return "skipped"
        return "success"

    @classmethod
    def _row_to_dict(cls, row: sqlite3.Row) -> Dict[str, Any]:
        try:
            raw_details = json.loads(row["details_json"] or "{}")
            if not isinstance(raw_details, dict):
                raw_details = {}
        except Exception:
            raw_details = {}

        sanitized_details = sanitize_audit_value("details", raw_details)
        event_type = str(row["event_type"])
        actor_id = row["actor_id"]
        if isinstance(actor_id, str) and actor_id.startswith("eyJ") and actor_id.count(".") == 2:
            actor_id = "[REDACTED_JWT]"

        target_id = row["target_id"]
        if isinstance(target_id, str):
            target_id = re.sub(r"[A-Za-z]:\\[^\s'\"]+", "[path]", target_id)

        return {
            "id": int(row["id"]),
            "eventType": event_type,
            "outcome": cls._derive_outcome(event_type, sanitized_details),
            "actorId": actor_id,
            "actorRole": row["actor_role"],
            "targetType": row["target_type"],
            "targetId": target_id,
            "details": sanitized_details,
            "createdAt": row["created_at"],
        }

    @staticmethod
    def _build_filter_clause(
        action_type: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        search: Optional[str] = None,
    ) -> Tuple[str, List[Any]]:
        conditions: List[str] = []
        params: List[Any] = []

        if action_type and action_type.strip().lower() != "all":
            conditions.append("UPPER(TRIM(event_type)) = UPPER(?)")
            params.append(action_type.strip())

        if date_from and date_from.strip():
            conditions.append("SUBSTR(created_at, 1, 10) >= ?")
            params.append(date_from.strip())

        if date_to and date_to.strip():
            conditions.append("SUBSTR(created_at, 1, 10) <= ?")
            params.append(date_to.strip())

        if search and search.strip():
            q = f"%{search.strip().lower()}%"
            conditions.append(
                "(LOWER(event_type) LIKE ? OR LOWER(COALESCE(actor_id, '')) LIKE ? OR LOWER(COALESCE(actor_role, '')) LIKE ? OR LOWER(COALESCE(target_type, '')) LIKE ? OR LOWER(COALESCE(target_id, '')) LIKE ?)"
            )
            params.extend([q, q, q, q, q])

        where_sql = f" WHERE {' AND '.join(conditions)}" if conditions else ""
        return where_sql, params

    def record(
        self,
        event_type: str,
        actor_id: Optional[str] = None,
        actor_role: Optional[str] = None,
        target_type: Optional[str] = None,
        target_id: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Inserts a sanitized audit log entry."""
        now_iso = datetime.now(timezone.utc).isoformat()
        sanitized_details = sanitize_audit_value("details", details or {})
        safe_details = json.dumps(sanitized_details, ensure_ascii=False)
        try:
            with self.db.connection(write=True) as conn:
                conn.execute(
                    """
                    INSERT INTO audit_logs (
                        event_type, actor_id, actor_role, target_type, target_id, details_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        event_type.strip(),
                        actor_id,
                        actor_role,
                        target_type,
                        target_id,
                        safe_details,
                        now_iso,
                    ),
                )
        except Exception as e:
            logger.warning(f"Could not write audit log '{event_type}': {e}")

    def list_recent(self, limit: int = 50, event_type: Optional[str] = None) -> List[Dict[str, Any]]:
        """Retrieves recent audit entries for administrative inspection."""
        return self.list_filtered(action_type=event_type, limit=limit, offset=0)

    def count_filtered(
        self,
        action_type: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        search: Optional[str] = None,
    ) -> int:
        where_sql, params = self._build_filter_clause(
            action_type=action_type,
            date_from=date_from,
            date_to=date_to,
            search=search,
        )
        with self.db.connection(write=False) as conn:
            row = conn.execute(f"SELECT COUNT(*) FROM audit_logs{where_sql}", params).fetchone()
            return int(row[0]) if row else 0

    def list_filtered(
        self,
        action_type: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """Retrieves sanitized, filtered, server-paginated audit logs ordered newest first."""
        safe_limit = max(1, min(500, int(limit)))
        safe_offset = max(0, int(offset))
        where_sql, params = self._build_filter_clause(
            action_type=action_type,
            date_from=date_from,
            date_to=date_to,
            search=search,
        )
        sql = f"SELECT * FROM audit_logs{where_sql} ORDER BY id DESC LIMIT ? OFFSET ?"
        params.extend([safe_limit, safe_offset])

        with self.db.connection(write=False) as conn:
            rows = conn.execute(sql, params).fetchall()
            return [self._row_to_dict(r) for r in rows]

    def list_action_types(self) -> List[str]:
        """Returns sorted distinct event types currently present in audit_logs."""
        with self.db.connection(write=False) as conn:
            rows = conn.execute("SELECT DISTINCT event_type FROM audit_logs ORDER BY event_type ASC").fetchall()
            return [str(r["event_type"]) for r in rows if r["event_type"]]

    def export_filtered_csv(
        self,
        action_type: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 5000,
    ) -> str:
        """Generates a formula-injection-safe CSV string of sanitized matching audit logs."""
        safe_limit = max(1, min(5000, int(limit)))
        rows = self.list_filtered(
            action_type=action_type,
            date_from=date_from,
            date_to=date_to,
            search=search,
            limit=safe_limit,
            offset=0,
        )

        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator="\n")
        writer.writerow(
            [
                "id",
                "eventType",
                "outcome",
                "actorId",
                "actorRole",
                "targetType",
                "targetId",
                "details",
                "createdAt",
            ]
        )
        for item in rows:
            details_str = json.dumps(item.get("details") or {}, ensure_ascii=False)
            writer.writerow(
                [
                    neutralize_csv_cell(item.get("id")),
                    neutralize_csv_cell(item.get("eventType")),
                    neutralize_csv_cell(item.get("outcome")),
                    neutralize_csv_cell(item.get("actorId") or ""),
                    neutralize_csv_cell(item.get("actorRole") or ""),
                    neutralize_csv_cell(item.get("targetType") or ""),
                    neutralize_csv_cell(item.get("targetId") or ""),
                    neutralize_csv_cell(details_str),
                    neutralize_csv_cell(item.get("createdAt")),
                ]
            )
        return buf.getvalue()


def get_audit_repository() -> AuditLogRepository:
    return AuditLogRepository(get_database_manager())
