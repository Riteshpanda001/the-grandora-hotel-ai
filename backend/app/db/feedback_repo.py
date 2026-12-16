"""
Persistent Guest Feedback Repository backed by SQLite.
Replaces in-memory _FEEDBACK_LOG and unindexed JSON file appends.
"""

import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.db.database import DatabaseManager, get_database_manager


class FeedbackRepository:
    """SQLite persistence for guest AI Concierge feedback ratings & comments."""

    def __init__(self, db: Optional[DatabaseManager] = None):
        self.db = db or get_database_manager()

    @staticmethod
    def _mask_identifier(value: Optional[str]) -> Optional[str]:
        """Masks session/message identifiers so internal secrets or raw tokens are never leaked."""
        if not value:
            return None
        clean = str(value).strip()
        if not clean:
            return None
        if len(clean) <= 4:
            return "***"
        if len(clean) <= 8:
            return f"{clean[:2]}***{clean[-2:]}"
        return f"{clean[:4]}...{clean[-4:]}"

    @classmethod
    def _row_to_admin_dict(cls, row: sqlite3.Row) -> Dict[str, Any]:
        rating = int(row["rating"])
        sentiment = "positive" if rating >= 4 else ("negative" if rating <= 2 else "neutral")
        comments = row["comments"] or ""
        has_account = bool(row["user_id"])
        return {
            "id": row["id"],
            "rating": rating,
            "sentiment": sentiment,
            "comments": comments,
            "hasComments": bool(comments.strip()),
            "guestType": "Authenticated Guest" if has_account else "Anonymous Visitor",
            "hasAuthenticatedAccount": has_account,
            "sessionReference": cls._mask_identifier(row["session_id"]),
            "messageId": cls._mask_identifier(row["message_id"]),
            "submitted_at": row["submitted_at"],
            "submittedAt": row["submitted_at"],
        }

    @staticmethod
    def _build_filter_clause(
        rating_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> tuple[str, List[Any]]:
        conditions: List[str] = []
        params: List[Any] = []

        if rating_filter and rating_filter.strip().lower() != "all":
            rf = rating_filter.strip().lower()
            if rf == "positive":
                conditions.append("rating >= 4")
            elif rf == "negative":
                conditions.append("rating <= 2")
            elif rf == "neutral":
                conditions.append("rating = 3")
            elif rf in {"1", "2", "3", "4", "5"}:
                conditions.append("rating = ?")
                params.append(int(rf))

        if date_from and date_from.strip():
            conditions.append("SUBSTR(submitted_at, 1, 10) >= ?")
            params.append(date_from.strip())

        if date_to and date_to.strip():
            conditions.append("SUBSTR(submitted_at, 1, 10) <= ?")
            params.append(date_to.strip())

        where_sql = f" WHERE {' AND '.join(conditions)}" if conditions else ""
        return where_sql, params

    def create(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        submitted_at = entry.get("submitted_at") or datetime.now(timezone.utc).isoformat()
        rating = max(1, min(5, int(entry["rating"])))
        comments = (entry.get("comments") or "").strip()
        message_id = entry.get("message_id")

        with self.db.connection(write=True) as conn:
            if message_id:
                existing = conn.execute(
                    """
                    SELECT id, rating, comments, submitted_at
                    FROM feedback
                    WHERE session_id = ? AND message_id = ?
                    LIMIT 1
                    """,
                    (entry["session_id"], message_id),
                ).fetchone()
                if existing is not None:
                    # Update rating if toggled, otherwise return existing row idempotently without duplicating
                    if int(existing["rating"]) != rating or (existing["comments"] or "") != comments:
                        conn.execute(
                            "UPDATE feedback SET rating = ?, comments = ?, submitted_at = ? WHERE id = ?",
                            (rating, comments, submitted_at, existing["id"]),
                        )
                        return {
                            **entry,
                            "id": existing["id"],
                            "rating": rating,
                            "comments": comments,
                            "submitted_at": submitted_at,
                            "updated": True,
                        }
                    return {
                        **entry,
                        "id": existing["id"],
                        "rating": int(existing["rating"]),
                        "comments": existing["comments"] or "",
                        "submitted_at": existing["submitted_at"],
                        "duplicate": True,
                    }

            conn.execute(
                """
                INSERT INTO feedback (id, session_id, message_id, rating, comments, user_id, submitted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry["id"],
                    entry["session_id"],
                    message_id,
                    rating,
                    comments,
                    entry.get("user_id"),
                    submitted_at,
                ),
            )
        return {**entry, "rating": rating, "comments": comments, "submitted_at": submitted_at}

    def list_recent(
        self,
        limit: int = 50,
        offset: int = 0,
        rating_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        safe_limit = max(1, min(500, int(limit)))
        safe_offset = max(0, int(offset))
        where_sql, params = self._build_filter_clause(
            rating_filter=rating_filter,
            date_from=date_from,
            date_to=date_to,
        )
        query = (
            f"SELECT * FROM feedback{where_sql} "
            "ORDER BY submitted_at DESC, id DESC LIMIT ? OFFSET ?"
        )
        params.extend([safe_limit, safe_offset])
        with self.db.connection(write=False) as conn:
            rows = conn.execute(query, params).fetchall()
            return [self._row_to_admin_dict(r) for r in rows]

    def count_filtered(
        self,
        rating_filter: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> int:
        where_sql, params = self._build_filter_clause(
            rating_filter=rating_filter,
            date_from=date_from,
            date_to=date_to,
        )
        with self.db.connection(write=False) as conn:
            row = conn.execute(f"SELECT COUNT(*) FROM feedback{where_sql}", params).fetchone()
            return int(row[0]) if row else 0

    def get_summary(
        self,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> Dict[str, Any]:
        where_sql, params = self._build_filter_clause(date_from=date_from, date_to=date_to)
        with self.db.connection(write=False) as conn:
            row = conn.execute(
                f"""
                SELECT
                    COUNT(*) AS total,
                    COALESCE(AVG(rating), 0) AS avg_rating,
                    SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) AS positive_count,
                    SUM(CASE WHEN rating = 3 THEN 1 ELSE 0 END) AS neutral_count,
                    SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END) AS negative_count
                FROM feedback{where_sql}
                """,
                params,
            ).fetchone()

            rating_rows = conn.execute(
                f"SELECT rating, COUNT(*) AS cnt FROM feedback{where_sql} GROUP BY rating",
                params,
            ).fetchall()

            trend_rows = conn.execute(
                f"""
                SELECT
                    SUBSTR(submitted_at, 1, 10) AS day,
                    COUNT(*) AS total,
                    SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) AS positive,
                    SUM(CASE WHEN rating = 3 THEN 1 ELSE 0 END) AS neutral,
                    SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END) AS negative
                FROM feedback{where_sql}
                GROUP BY day
                ORDER BY day ASC
                """,
                params,
            ).fetchall()

        total = int(row["total"] or 0)
        positive = int(row["positive_count"] or 0)
        neutral = int(row["neutral_count"] or 0)
        negative = int(row["negative_count"] or 0)
        satisfaction_pct = round((positive / total) * 100.0, 1) if total > 0 else 0.0

        counts_by_rating = {int(r["rating"]): int(r["cnt"]) for r in rating_rows}
        rating_distribution = [
            {
                "rating": star,
                "count": counts_by_rating.get(star, 0),
                "percentage": round((counts_by_rating.get(star, 0) / total) * 100.0, 1) if total > 0 else 0.0,
            }
            for star in (5, 4, 3, 2, 1)
        ]

        daily_trends = [
            {
                "date": str(tr["day"]),
                "total": int(tr["total"] or 0),
                "positive": int(tr["positive"] or 0),
                "neutral": int(tr["neutral"] or 0),
                "negative": int(tr["negative"] or 0),
            }
            for tr in trend_rows
            if tr["day"]
        ]

        return {
            "total": total,
            "averageRating": round(float(row["avg_rating"] or 0.0), 2),
            "positive": positive,
            "neutral": neutral,
            "negative": negative,
            "satisfactionPercentage": satisfaction_pct,
            "satisfactionDefinition": "Positive ratings (>= 4/5) divided by total feedback records * 100",
            "ratingDistribution": rating_distribution,
            "dailyTrends": daily_trends,
            "dateRange": {"dateFrom": date_from, "dateTo": date_to},
        }


def get_feedback_repository() -> FeedbackRepository:
    return FeedbackRepository(get_database_manager())
