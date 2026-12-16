"""
Chat endpoints for guest inquiries.
Supports full conversational turns with persistent SQLite session memory,
authenticated & anonymous cryptographic ownership enforcement, citation retrieval,
and SSE streaming.
"""

import asyncio
import json
import secrets
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse

from app.models.chat_models import ChatRequest, ChatResponse, ChatMessage
from app.services.chat_service import ChatService
from app.services.llm_service import LLMStreamInterruptedError
from app.db.chat_repo import (
    ChatSessionAccessError,
    ChatSessionAuthRequiredError,
    ChatSessionDeletedError,
    ChatSessionExpiredError,
)
from app.core.config import get_settings
from app.core.security import verify_api_key
from app.core.auth import AuthenticatedUser, get_current_user, get_optional_user
from app.core.rate_limit import rate_limit_chat
from app.core.logging_config import logger

router = APIRouter(tags=["AI Concierge Chat"])

ANON_CHAT_COOKIE_NAME = "grandora_chat_secret"

# Global ChatService instance wired up during application lifespan
_chat_service: Optional[ChatService] = None


def set_chat_service(service: ChatService):
    global _chat_service
    _chat_service = service


def get_chat_service() -> ChatService:
    global _chat_service
    if _chat_service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Chat service is initializing. Please retry in a few moments.",
        )
    return _chat_service


def _resolve_anon_token(http_request: Request, user: Optional[AuthenticatedUser]) -> Tuple[Optional[str], bool]:
    """
    Returns `(anon_token, should_set_cookie)` for anonymous session ownership binding.
    """
    existing_cookie = (http_request.cookies.get(ANON_CHAT_COOKIE_NAME) or "").strip()
    if existing_cookie:
        return existing_cookie, False
    if user is None:
        return secrets.token_urlsafe(24), True
    return None, False


def _attach_anon_cookie(response: Response, anon_token: Optional[str], should_set: bool) -> None:
    if not should_set or not anon_token:
        return
    settings = get_settings()
    ttl_seconds = max(300, int(settings.CHAT_SESSION_TTL_MINUTES) * 60)
    response.set_cookie(
        key=ANON_CHAT_COOKIE_NAME,
        value=anon_token,
        max_age=ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        path="/api",
    )


def _translate_session_error(exc: Exception) -> HTTPException:
    if isinstance(exc, ChatSessionAuthRequiredError):
        return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc))
    if isinstance(exc, (ChatSessionDeletedError, ChatSessionExpiredError)):
        return HTTPException(status_code=status.HTTP_410_GONE, detail=str(exc))
    if isinstance(exc, ChatSessionAccessError):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    return HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Chat session error.")


@router.post("/chat", response_model=ChatResponse)
async def chat_endpoint(
    http_request: Request,
    http_response: Response,
    request: ChatRequest,
    chat_svc: ChatService = Depends(get_chat_service),
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _rate: None = Depends(rate_limit_chat),
    _auth: str = Depends(verify_api_key),
):
    """
    Primary AI Concierge conversation endpoint.
    Retrieves grounded hotel compendium information and responds with formal concierge etiquette.
    """
    anon_token, should_set_cookie = _resolve_anon_token(http_request, user)
    try:
        result = await chat_svc.handle_chat(
            request,
            user_id=user.id if user else None,
            is_admin=user.is_admin if user else False,
            anon_token=anon_token,
        )
        _attach_anon_cookie(http_response, anon_token, should_set_cookie)
        return result
    except (
        ChatSessionAuthRequiredError,
        ChatSessionAccessError,
        ChatSessionDeletedError,
        ChatSessionExpiredError,
    ) as e:
        raise _translate_session_error(e)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error handling chat request: {type(e).__name__}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while consulting The Grandora Hotel concierge. Please try again shortly.",
        )


@router.post("/chat/stream")
async def chat_stream_endpoint(
    http_request: Request,
    request: ChatRequest,
    chat_svc: ChatService = Depends(get_chat_service),
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _rate: None = Depends(rate_limit_chat),
    _auth: str = Depends(verify_api_key),
):
    """
    Streaming endpoint emitting structured SSE events:
    - JSON payload events: {"type": "meta"|"sources"|"token"|"done"|"error", ...}
    - Followed by final `data: [DONE]` marker.
    """
    anon_token, should_set_cookie = _resolve_anon_token(http_request, user)
    try:
        resolved_session_id = chat_svc.get_or_create_session(
            session_id=request.session_id,
            user_id=user.id if user else None,
            is_admin=user.is_admin if user else False,
            anon_token=anon_token,
        )
        request.session_id = resolved_session_id
    except (
        ChatSessionAuthRequiredError,
        ChatSessionAccessError,
        ChatSessionDeletedError,
        ChatSessionExpiredError,
    ) as e:
        raise _translate_session_error(e)

    rate_limit_headers = dict(getattr(http_request.state, "rate_limit_headers", {}))

    async def event_generator():
        try:
            async for event in chat_svc.handle_chat_stream(
                request,
                user_id=user.id if user else None,
                is_admin=user.is_admin if user else False,
                anon_token=anon_token,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"
        except asyncio.CancelledError:
            logger.info(f"Client cancelled SSE stream for session '{resolved_session_id}'.")
            return
        except LLMStreamInterruptedError as e:
            logger.warning(f"Stream interrupted for session '{resolved_session_id}': {e}")
            err_payload = {"type": "error", "message": str(e), "partial": True}
            yield f"data: {json.dumps(err_payload)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error during streaming: {type(e).__name__}: {e}", exc_info=True)
            err_payload = {"type": "error", "message": "Unable to complete response right now. Please try again."}
            yield f"data: {json.dumps(err_payload)}\n\n"
            yield "data: [DONE]\n\n"

    streaming_resp = StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            **rate_limit_headers,
        },
    )
    _attach_anon_cookie(streaming_resp, anon_token, should_set_cookie)
    return streaming_resp


@router.get("/chat/sessions", response_model=List[Dict[str, Any]])
async def list_my_chat_sessions(
    http_request: Request,
    response: Response,
    limit: int = Query(15, ge=1, le=50),
    offset: int = Query(0, ge=0),
    chat_svc: ChatService = Depends(get_chat_service),
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _auth: str = Depends(verify_api_key),
):
    """
    Lists active persisted chat sessions owned by the caller:
    - Authenticated users: lists sessions owned by `user.id`.
    - Anonymous guests: requires a valid `HttpOnly` `grandora_chat_secret` cookie (else HTTP 401).
    """
    if user is not None:
        sessions, total = chat_svc.list_user_sessions_paginated(user.id, limit=limit, offset=offset)
        response.headers["X-Total-Count"] = str(total)
        return sessions

    anon_token = (http_request.cookies.get(ANON_CHAT_COOKIE_NAME) or "").strip()
    if not anon_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication or valid session cookie required.",
        )

    sessions, total = chat_svc.list_anon_sessions_paginated(anon_token, limit=limit, offset=offset)
    response.headers["X-Total-Count"] = str(total)
    return sessions


@router.get("/chat/history/{session_id}", response_model=List[ChatMessage])
async def get_history(
    session_id: str,
    http_request: Request,
    chat_svc: ChatService = Depends(get_chat_service),
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _auth: str = Depends(verify_api_key),
):
    """Retrieves conversation history for an active session with strict ownership enforcement."""
    anon_token = (http_request.cookies.get(ANON_CHAT_COOKIE_NAME) or "").strip() or None
    try:
        return chat_svc.get_history(
            session_id=session_id,
            user_id=user.id if user else None,
            is_admin=user.is_admin if user else False,
            anon_token=anon_token,
        )
    except (
        ChatSessionAuthRequiredError,
        ChatSessionAccessError,
        ChatSessionDeletedError,
        ChatSessionExpiredError,
    ) as e:
        raise _translate_session_error(e)


@router.delete("/chat/history/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def clear_history(
    session_id: str,
    http_request: Request,
    chat_svc: ChatService = Depends(get_chat_service),
    user: Optional[AuthenticatedUser] = Depends(get_optional_user),
    _auth: str = Depends(verify_api_key),
):
    """Clears conversation history and marks delete tombstone with ownership enforcement."""
    anon_token = (http_request.cookies.get(ANON_CHAT_COOKIE_NAME) or "").strip() or None
    try:
        chat_svc.clear_history(
            session_id=session_id,
            user_id=user.id if user else None,
            is_admin=user.is_admin if user else False,
            anon_token=anon_token,
        )
        return None
    except (
        ChatSessionAuthRequiredError,
        ChatSessionAccessError,
        ChatSessionDeletedError,
        ChatSessionExpiredError,
    ) as e:
        raise _translate_session_error(e)
