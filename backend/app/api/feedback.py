"""
Guest feedback collection and review endpoints.
Persists all feedback ratings and comments in SQLite (`feedback` table).
"""

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.models.chat_models import FeedbackRequest, FeedbackResponse
from app.core.security import verify_api_key, validate_date_range_filters
from app.core.auth import AuthenticatedUser, get_optional_user, require_admin
from app.core.rate_limit import rate_limit_feedback
from app.core.logging_config import logger
from app.db.chat_repo import (
    ChatRepository,
    ChatSessionAccessError,
    ChatSessionAuthRequiredError,
    get_chat_repository,
)
from app.db.feedback_repo import get_feedback_repository
from app.db.audit_repo import get_audit_repository

router = APIRouter(tags=["Guest Feedback"])


@router.post("/feedback", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    http_request: Request,
    request: FeedbackRequest,
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _rate: None = Depends(rate_limit_feedback),
    _auth: str = Depends(verify_api_key),
):
    """Submits guest feedback regarding an AI concierge interaction."""
    clean_sid = request.session_id.strip()
    anon_token = (http_request.cookies.get("grandora_chat_secret") or "").strip() or None

    # Enforce conversation ownership when feedback targets an existing persisted session
    chat_repo = get_chat_repository()
    with chat_repo.db.connection(write=False) as conn:
        session_row = conn.execute(
            "SELECT user_id, anon_token_hash, deleted_at FROM chat_sessions WHERE session_id = ?",
            (clean_sid,),
        ).fetchone()
    if session_row is not None:
        try:
            ChatRepository._assert_session_owner(
                owner_id=session_row["user_id"],
                anon_token_hash=session_row["anon_token_hash"],
                user_id=user.id if user else None,
                is_admin=user.is_admin if user else False,
                anon_token=anon_token,
                action="submit feedback for",
            )
        except ChatSessionAuthRequiredError as exc:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
        except ChatSessionAccessError as exc:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
        if session_row["deleted_at"] is not None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot submit feedback for a deleted conversation.",
            )

    feedback_id = f"fb_{uuid.uuid4().hex[:10]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    entry = {
        "id": feedback_id,
        "session_id": clean_sid,
        "message_id": request.message_id.strip() if request.message_id else None,
        "rating": request.rating,
        "comments": request.comments.strip() if request.comments else "",
        "user_id": user.id if user else None,
        "submitted_at": now_iso,
    }

    try:
        repo = get_feedback_repository()
        saved = repo.create(entry)
        persisted_id = str(saved.get("id") or feedback_id)
        if not saved.get("duplicate"):
            get_audit_repository().record(
                event_type="FEEDBACK_SUBMITTED",
                actor_id=user.id if user else "anonymous",
                actor_role="guest" if user else "public",
                target_type="feedback",
                target_id=persisted_id,
                details={"rating": request.rating, "session_id": entry["session_id"]},
            )
    except Exception as e:
        logger.error(f"Database error saving feedback '{feedback_id}': {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to store your feedback right now. Please try again later.",
        )

    logger.info(f"Recorded feedback {persisted_id}: Rating {request.rating}/5 for session {entry['session_id']}")

    return FeedbackResponse(
        id=persisted_id,
        status="recorded",
        message="Thank you for your valuable feedback. The Grandora Hotel management continually refines our guest service excellence.",
    )


_ALLOWED_RATING_FILTERS = {"all", "positive", "negative", "neutral", "1", "2", "3", "4", "5"}


@router.get("/feedback", response_model=List[Dict[str, Any]])
async def list_feedback(
    response: Response,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    rating: Optional[str] = Query(None, description="Filter by sentiment or star rating (all, positive, negative, neutral, 1-5)"),
    date_from: Optional[str] = Query(None, alias="dateFrom", description="Submitted date lower bound YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, alias="dateTo", description="Submitted date upper bound YYYY-MM-DD"),
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> List[Dict[str, Any]]:
    """
    Retrieves paginated guest feedback entries from SQLite (Admin only).
    Exposes total matching count via `X-Total-Count` and redacts sensitive identifiers.
    """
    clean_rating = rating.strip().lower() if rating and rating.strip() else None
    if clean_rating and clean_rating not in _ALLOWED_RATING_FILTERS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid rating filter. Allowed values: all, positive, negative, neutral, 1-5.",
        )

    clean_from, clean_to = validate_date_range_filters(date_from, date_to)
    repo = get_feedback_repository()
    total_matching = repo.count_filtered(
        rating_filter=clean_rating,
        date_from=clean_from,
        date_to=clean_to,
    )
    response.headers["X-Total-Count"] = str(total_matching)
    return repo.list_recent(
        limit=limit,
        offset=offset,
        rating_filter=clean_rating,
        date_from=clean_from,
        date_to=clean_to,
    )


@router.get("/feedback/summary")
async def feedback_summary(
    date_from: Optional[str] = Query(None, alias="dateFrom", description="Submitted date lower bound YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, alias="dateTo", description="Submitted date upper bound YYYY-MM-DD"),
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """Retrieves aggregated guest feedback metrics, rating distribution, and daily trends (Admin only)."""
    clean_from, clean_to = validate_date_range_filters(date_from, date_to)
    return get_feedback_repository().get_summary(date_from=clean_from, date_to=clean_to)
