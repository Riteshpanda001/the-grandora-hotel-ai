"""
Guest feedback collection and review endpoints.
"""

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, status
from app.models.chat_models import FeedbackRequest, FeedbackResponse
from app.core.config import get_settings
from app.core.security import verify_api_key
from app.core.logging_config import logger

router = APIRouter(tags=["Guest Feedback"])

# In-memory and on-disk feedback storage
_FEEDBACK_LOG: List[Dict[str, Any]] = []


def _save_feedback_to_disk(entry: Dict[str, Any]):
    try:
        settings = get_settings()
        file_path = settings.RESOLVED_VECTOR_STORE_DIR / "guest_feedback.json"
        existing = []
        if file_path.exists():
            with open(file_path, "r", encoding="utf-8") as f:
                existing = json.load(f)
        existing.append(entry)
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(existing, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.warning(f"Could not write feedback to disk: {e}")


@router.post("/feedback", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    request: FeedbackRequest,
    _auth: str = Depends(verify_api_key)
):
    """Submits guest feedback regarding an AI concierge interaction."""
    feedback_id = f"fb_{uuid.uuid4().hex[:10]}"
    entry = {
        "id": feedback_id,
        "session_id": request.session_id,
        "message_id": request.message_id,
        "rating": request.rating,
        "comments": request.comments,
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }
    _FEEDBACK_LOG.append(entry)
    _save_feedback_to_disk(entry)

    logger.info(f"Recorded feedback {feedback_id}: Rating {request.rating}/5 for session {request.session_id}")

    return FeedbackResponse(
        id=feedback_id,
        status="recorded",
        message="Thank you for your valuable feedback. The Grandora Hotel management continually refines our guest service excellence."
    )


@router.get("/feedback", response_model=List[Dict[str, Any]])
async def list_feedback(_auth: str = Depends(verify_api_key)):
    """Retrieves list of recorded guest feedback entries."""
    return _FEEDBACK_LOG[-50:]
