"""
Persistent Chat Session and Message Repository backed by SQLite.

Supports:
- Atomic single-transaction session creation, TTL purging, and ownership enforcement.
- Cryptographic anonymous session tokens (HttpOnly cookie binding) preventing session hijacking
  from session_id possession alone.
- Deletion tombstones (`deleted_at`) ensuring deleted or expired sessions cannot be resurrected
  by slow background LLM completions or unauthorized callers.
"""

import hashlib
import hmac
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.core.config import get_settings
from app.db.database import DatabaseManager, get_database_manager
from app.models.chat_models import ChatMessage, MessageRole


class ChatSessionAccessError(PermissionError):
    """Raised when a caller attempts to access a session owned by another user."""


class ChatSessionAuthRequiredError(PermissionError):
    """Raised when an unauthenticated caller attempts to access a user-owned session."""


class ChatSessionDeletedError(PermissionError):
    """Raised when attempting to write to or reopen an explicitly deleted session."""


class ChatSessionExpiredError(PermissionError):
    """Raised when attempting to access or append to an expired session."""


class ChatRepository:
    """SQLite persistence for AI Concierge sessions and messages."""

    def __init__(self, db: Optional[DatabaseManager] = None):
        self.db = db or get_database_manager()
        self.settings = get_settings()

    @staticmethod
    def _normalize_session_id(session_id: Optional[str]) -> str:
        return (session_id or "").strip()

    @staticmethod
    def hash_anon_token(anon_token: Optional[str]) -> Optional[str]:
        cleaned = (anon_token or "").strip()
        if not cleaned:
            return None
        return hashlib.sha256(cleaned.encode("utf-8")).hexdigest()

    def _expiry_iso(self, now: Optional[datetime] = None) -> str:
        base = now or datetime.now(timezone.utc)
        ttl = max(5, int(self.settings.CHAT_SESSION_TTL_MINUTES))
        return (base + timedelta(minutes=ttl)).isoformat()

    def purge_expired_sessions(self) -> int:
        """Removes expired chat sessions (preserving recent delete tombstones until TTL lapses)."""
        now_iso = datetime.now(timezone.utc).isoformat()
        with self.db.connection(write=True) as conn:
            cur = conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
            return cur.rowcount

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        clean_id = self._normalize_session_id(session_id)
        if not clean_id:
            return None
        now_iso = datetime.now(timezone.utc).isoformat()
        with self.db.connection(write=False) as conn:
            row = conn.execute(
                """
                SELECT * FROM chat_sessions
                WHERE session_id = ? AND expires_at >= ? AND deleted_at IS NULL
                """,
                (clean_id, now_iso),
            ).fetchone()
            return dict(row) if row else None

    @staticmethod
    def _assert_session_owner(
        owner_id: Optional[str],
        anon_token_hash: Optional[str],
        user_id: Optional[str],
        is_admin: bool,
        anon_token: Optional[str],
        action: str = "access",
    ) -> None:
        if is_admin:
            return

        if owner_id:
            if not user_id:
                raise ChatSessionAuthRequiredError(f"Authentication required to {action} this conversation.")
            if owner_id != user_id:
                raise ChatSessionAccessError(f"Access denied. You do not have permission to {action} this conversation.")
            return

        # Anonymous session: possession of session_id alone is insufficient when anon_token_hash is set
        if anon_token_hash:
            presented_hash = ChatRepository.hash_anon_token(anon_token)
            if not presented_hash or not hmac.compare_digest(presented_hash, anon_token_hash):
                raise ChatSessionAccessError(f"Invalid or missing session ownership credential to {action} conversation.")

    def ensure_session_access(
        self,
        session_id: Optional[str],
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
        create_if_missing: bool = True,
    ) -> str:
        """
        Atomically validates session ownership, expiration, and deletion state inside a single write transaction.
        - Active owned session: enforces owner user_id (or matching anon_token for anonymous sessions), refreshes TTL.
        - Authenticated caller continuing their own anonymous session must hold matching anon_token to upgrade user_id.
        - Explicitly deleted session: raises ChatSessionDeletedError (or ownership error if unauthorized) without resurrecting.
        - Expired session: raises ChatSessionExpiredError (or ownership error if unauthorized) without recycling the ID.
        """
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        expires_iso = self._expiry_iso(now)
        clean_requested = self._normalize_session_id(session_id)
        target_id = clean_requested or f"grandora_{uuid.uuid4().hex[:16]}"
        presented_anon_hash = self.hash_anon_token(anon_token)

        with self.db.connection(write=True) as conn:
            existing_row = conn.execute(
                """
                SELECT session_id, user_id, anon_token_hash, expires_at, deleted_at
                FROM chat_sessions
                WHERE session_id = ?
                """,
                (target_id,),
            ).fetchone()

            if existing_row is not None:
                owner_id = existing_row["user_id"]
                anon_hash = existing_row["anon_token_hash"]
                deleted_at = existing_row["deleted_at"]
                is_active = str(existing_row["expires_at"]) >= now_iso

                # Always enforce ownership BEFORE revealing deleted/expired state
                self._assert_session_owner(
                    owner_id=owner_id,
                    anon_token_hash=anon_hash,
                    user_id=user_id,
                    is_admin=is_admin,
                    anon_token=anon_token,
                    action="access",
                )

                if deleted_at is not None:
                    raise ChatSessionDeletedError("This conversation was deleted and cannot be resumed.")

                if not is_active:
                    conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
                    raise ChatSessionExpiredError("This conversation session has expired. Please start a new chat.")

                # Upgrade caller's own cookie-verified anonymous session on login; otherwise refresh TTL
                if not owner_id and user_id and anon_hash:
                    conn.execute(
                        """
                        UPDATE chat_sessions
                        SET user_id = ?, anon_token_hash = NULL, last_active_at = ?, expires_at = ?
                        WHERE session_id = ?
                        """,
                        (user_id, now_iso, expires_iso, target_id),
                    )
                else:
                    conn.execute(
                        "UPDATE chat_sessions SET last_active_at = ?, expires_at = ? WHERE session_id = ?",
                        (now_iso, expires_iso, target_id),
                    )
                conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
                return target_id

            # Session not found: purge expired sessions and optionally create inside the same transaction
            conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
            if not create_if_missing:
                return ""

            bound_anon_hash = None if user_id else presented_anon_hash
            conn.execute(
                """
                INSERT INTO chat_sessions (
                    session_id, user_id, anon_token_hash, created_at, last_active_at, expires_at, message_count, deleted_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 0, NULL)
                """,
                (target_id, user_id, bound_anon_hash, now_iso, now_iso, expires_iso),
            )
            return target_id

    def append_message(
        self,
        session_id: str,
        role: MessageRole,
        content: str,
        sources: Optional[List[Dict[str, Any]]] = None,
        model_used: str = "",
        user_id: Optional[str] = None,
    ) -> bool:
        """
        Appends a chat turn if and only if the parent session exists, is active, and was not deleted.
        Never resurrects expired or deleted sessions and never raises FOREIGN KEY errors.
        Returns True if persisted, False if the session is no longer active/present.
        """
        clean_id = self._normalize_session_id(session_id)
        if not clean_id:
            raise ValueError("session_id cannot be empty when appending a chat message.")

        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        expires_iso = self._expiry_iso(now)
        max_msgs = max(4, int(self.settings.CHAT_MAX_HISTORY_MESSAGES))

        with self.db.connection(write=True) as conn:
            parent = conn.execute(
                "SELECT session_id, user_id, expires_at, deleted_at FROM chat_sessions WHERE session_id = ?",
                (clean_id,),
            ).fetchone()
            if parent is None:
                return False
            if parent["deleted_at"] is not None:
                return False
            if str(parent["expires_at"]) < now_iso:
                return False

            conn.execute(
                """
                INSERT INTO chat_messages (session_id, role, content, sources_json, model_used, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_id,
                    role.value,
                    content,
                    json.dumps(sources or [], ensure_ascii=False),
                    model_used,
                    now_iso,
                ),
            )
            conn.execute(
                """
                DELETE FROM chat_messages
                WHERE session_id = ?
                  AND id NOT IN (
                      SELECT id FROM chat_messages
                      WHERE session_id = ?
                      ORDER BY id DESC
                      LIMIT ?
                  )
                """,
                (clean_id, clean_id, max_msgs),
            )
            count_row = conn.execute(
                "SELECT COUNT(*) FROM chat_messages WHERE session_id = ?",
                (clean_id,),
            ).fetchone()
            conn.execute(
                "UPDATE chat_sessions SET last_active_at = ?, expires_at = ?, message_count = ? WHERE session_id = ?",
                (now_iso, expires_iso, int(count_row[0]) if count_row else 0, clean_id),
            )
        return True

    def get_history(
        self,
        session_id: str,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> List[ChatMessage]:
        clean_id = self._normalize_session_id(session_id)
        if not clean_id:
            return []

        now_iso = datetime.now(timezone.utc).isoformat()
        with self.db.connection(write=True) as conn:
            conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
            existing = conn.execute(
                "SELECT session_id, user_id, anon_token_hash, deleted_at FROM chat_sessions WHERE session_id = ? AND expires_at >= ?",
                (clean_id, now_iso),
            ).fetchone()
            if not existing:
                return []

            self._assert_session_owner(
                owner_id=existing["user_id"],
                anon_token_hash=existing["anon_token_hash"],
                user_id=user_id,
                is_admin=is_admin,
                anon_token=anon_token,
                action="view",
            )

            if existing["deleted_at"] is not None:
                return []

            rows = conn.execute(
                "SELECT role, content, sources_json, created_at FROM chat_messages WHERE session_id = ? ORDER BY id ASC",
                (clean_id,),
            ).fetchall()

        messages: List[ChatMessage] = []
        for r in rows:
            try:
                role = MessageRole(r["role"])
            except ValueError:
                role = MessageRole.ASSISTANT
            parsed_sources: List[Dict[str, Any]] = []
            try:
                raw_sources = json.loads(r["sources_json"] or "[]")
                if isinstance(raw_sources, list):
                    parsed_sources = [s for s in raw_sources if isinstance(s, dict)]
            except Exception:
                parsed_sources = []
            ts = datetime.fromisoformat(r["created_at"])
            messages.append(
                ChatMessage(
                    role=role,
                    content=r["content"],
                    sources=parsed_sources,
                    timestamp=ts,
                )
            )
        return messages

    def clear_history(
        self,
        session_id: str,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> bool:
        clean_id = self._normalize_session_id(session_id)
        if not clean_id:
            return False

        now_iso = datetime.now(timezone.utc).isoformat()
        with self.db.connection(write=True) as conn:
            conn.execute("DELETE FROM chat_sessions WHERE expires_at < ?", (now_iso,))
            existing = conn.execute(
                "SELECT session_id, user_id, anon_token_hash, deleted_at FROM chat_sessions WHERE session_id = ? AND expires_at >= ?",
                (clean_id, now_iso),
            ).fetchone()
            if not existing:
                return False

            self._assert_session_owner(
                owner_id=existing["user_id"],
                anon_token_hash=existing["anon_token_hash"],
                user_id=user_id,
                is_admin=is_admin,
                anon_token=anon_token,
                action="clear",
            )

            conn.execute("DELETE FROM chat_messages WHERE session_id = ?", (clean_id,))
            # Leave tombstone so slow concurrent LLM completions cannot resurrect the deleted session
            conn.execute(
                "UPDATE chat_sessions SET message_count = 0, deleted_at = COALESCE(deleted_at, ?) WHERE session_id = ?",
                (now_iso, clean_id),
            )
        return True

    @staticmethod
    def _derive_session_title(first_prompt: Optional[str]) -> str:
        collapsed = " ".join((first_prompt or "").split())
        if not collapsed:
            return "Grandora Conversation"
        if len(collapsed) <= 54:
            return collapsed
        clipped = collapsed[:51].rsplit(" ", 1)[0].strip() or collapsed[:51]
        return f"{clipped}…"

    def _format_session_rows(self, conn: Any, rows: List[Any]) -> List[Dict[str, Any]]:
        summaries: List[Dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            first_msg = conn.execute(
                "SELECT content FROM chat_messages WHERE session_id = ? AND role = 'user' ORDER BY id ASC LIMIT 1",
                (item["session_id"],),
            ).fetchone()
            item["title"] = self._derive_session_title(first_msg["content"] if first_msg else None)
            summaries.append(item)
        return summaries

    def list_user_sessions_paginated(
        self,
        user_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[List[Dict[str, Any]], int]:
        """Lists active, non-deleted sessions owned by an authenticated user with total count."""
        self.purge_expired_sessions()
        now_iso = datetime.now(timezone.utc).isoformat()
        safe_limit = max(1, min(50, limit))
        safe_offset = max(0, offset)
        with self.db.connection(write=False) as conn:
            total = int(
                conn.execute(
                    """
                    SELECT COUNT(*) FROM chat_sessions
                    WHERE user_id = ? AND expires_at >= ? AND deleted_at IS NULL
                    """,
                    (user_id, now_iso),
                ).fetchone()[0]
            )
            rows = conn.execute(
                """
                SELECT session_id, created_at, last_active_at, expires_at, message_count
                FROM chat_sessions
                WHERE user_id = ? AND expires_at >= ? AND deleted_at IS NULL
                ORDER BY last_active_at DESC
                LIMIT ? OFFSET ?
                """,
                (user_id, now_iso, safe_limit, safe_offset),
            ).fetchall()
            return self._format_session_rows(conn, rows), total

    def list_user_sessions(self, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        """Lists active, non-deleted sessions owned by an authenticated user."""
        items, _ = self.list_user_sessions_paginated(user_id=user_id, limit=limit, offset=0)
        return items

    def list_anon_sessions_paginated(
        self,
        anon_token: Optional[str],
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[List[Dict[str, Any]], int]:
        """Lists active, non-deleted anonymous sessions matching the verified HttpOnly cookie token hash."""
        presented_hash = self.hash_anon_token(anon_token)
        if not presented_hash:
            return [], 0
        self.purge_expired_sessions()
        now_iso = datetime.now(timezone.utc).isoformat()
        safe_limit = max(1, min(50, limit))
        safe_offset = max(0, offset)
        with self.db.connection(write=False) as conn:
            total = int(
                conn.execute(
                    """
                    SELECT COUNT(*) FROM chat_sessions
                    WHERE user_id IS NULL AND anon_token_hash = ? AND expires_at >= ? AND deleted_at IS NULL
                    """,
                    (presented_hash, now_iso),
                ).fetchone()[0]
            )
            rows = conn.execute(
                """
                SELECT session_id, created_at, last_active_at, expires_at, message_count
                FROM chat_sessions
                WHERE user_id IS NULL AND anon_token_hash = ? AND expires_at >= ? AND deleted_at IS NULL
                ORDER BY last_active_at DESC
                LIMIT ? OFFSET ?
                """,
                (presented_hash, now_iso, safe_limit, safe_offset),
            ).fetchall()
            return self._format_session_rows(conn, rows), total


def get_chat_repository() -> ChatRepository:
    return ChatRepository(get_database_manager())
