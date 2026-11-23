"""
Chat endpoints for guest inquiries.
Supports full conversational turns with session memory, citation retrieval, and SSE streaming.
"""

from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from app.models.chat_models import ChatRequest, ChatResponse, ChatMessage
from app.services.chat_service import ChatService
from app.core.security import verify_api_key
from app.core.logging_config import logger

router = APIRouter(tags=["AI Concierge Chat"])

# Global ChatService instance wired up during application lifespan
_chat_service: ChatService = None


def set_chat_service(service: ChatService):
    global _chat_service
    _chat_service = service


def get_chat_service() -> ChatService:
    global _chat_service
    if _chat_service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Chat service is initializing. Please retry in a few moments."
        )
    return _chat_service


@router.post("/chat", response_model=ChatResponse)
async def chat_endpoint(
    request: ChatRequest,
    chat_svc: ChatService = Depends(get_chat_service),
    _auth: str = Depends(verify_api_key)
):
    """
    Primary AI Concierge conversation endpoint.
    Retrieves grounded hotel compendium information and responds with formal concierge etiquette.
    """
    try:
        response = await chat_svc.handle_chat(request)
        return response
    except Exception as e:
        logger.error(f"Error handling chat request: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while consulting The Grandora Hotel concierge: {str(e)}"
        )


@router.post("/chat/stream")
async def chat_stream_endpoint(
    request: ChatRequest,
    chat_svc: ChatService = Depends(get_chat_service),
    _auth: str = Depends(verify_api_key)
):
    """
    Streaming endpoint emitting tokens via Server-Sent Events (SSE).
    """
    async def event_generator():
        try:
            async for token in chat_svc.rag_pipeline.execute_stream(request):
                # Standard SSE data frame format
                yield f"data: {token}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error during streaming: {e}", exc_info=True)
            yield f"data: [ERROR: {str(e)}]\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/chat/history/{session_id}", response_model=List[ChatMessage])
async def get_history(
    session_id: str,
    chat_svc: ChatService = Depends(get_chat_service),
    _auth: str = Depends(verify_api_key)
):
    """Retrieves conversation history for an active session."""
    return chat_svc.get_history(session_id)


@router.delete("/chat/history/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def clear_history(
    session_id: str,
    chat_svc: ChatService = Depends(get_chat_service),
    _auth: str = Depends(verify_api_key)
):
    """Clears conversation history for the specified session."""
    chat_svc.clear_history(session_id)
    return None
