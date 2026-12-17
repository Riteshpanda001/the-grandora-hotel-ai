"""
Chat conversation management service.
Coordinates persistent SQLite session storage, TTL expiration, ownership checks
(including anonymous cookie tokens), and invokes the RAG pipeline consistently.
"""

import asyncio
from typing import AsyncGenerator, Dict, List, Any, Optional
from app.models.chat_models import ChatRequest, ChatResponse, ChatMessage, MessageRole
from app.rag.rag_pipeline import RAGPipeline
from app.db.chat_repo import (
    ChatRepository,
    ChatSessionDeletedError,
    ChatSessionExpiredError,
    get_chat_repository,
)
from app.services.llm_service import LLMStreamInterruptedError
from app.utils.response_formatter import clean_concierge_response
from app.core.logging_config import logger


class ChatService:
    """Manages persistent chat sessions and coordinates conversations with the RAG pipeline."""

    def __init__(self, rag_pipeline: RAGPipeline, repo: Optional[ChatRepository] = None):
        self.rag_pipeline = rag_pipeline
        self.repo = repo or get_chat_repository()

    def get_or_create_session(
        self,
        session_id: Optional[str] = None,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> str:
        """Returns valid session_id, enforcing ownership, deletion tombstones, and TTL."""
        return self.repo.ensure_session_access(
            session_id=session_id,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
            create_if_missing=True,
        )

    def _prepare_session_and_history(
        self,
        request: ChatRequest,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> str:
        """Resolves a single active session ID and loads prior history consistently."""
        session_id = self.get_or_create_session(
            session_id=request.session_id,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )
        request.session_id = session_id

        existing_history = self.repo.get_history(
            session_id=session_id,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )
        if not request.conversation_history and existing_history:
            request.conversation_history = list(existing_history)

        return session_id

    def _persist_completed_turn(
        self,
        session_id: str,
        user_id: Optional[str],
        user_message: str,
        assistant_message: str,
        sources_payload: List[Dict[str, Any]],
        model_used: str,
    ) -> None:
        """
        Persists user and assistant turns only after completion.
        If the session was explicitly deleted or expired during a long LLM call,
        append_message() safely refuses persistence without resurrecting the session.
        """
        wrote_user = self.repo.append_message(
            session_id=session_id,
            role=MessageRole.USER,
            content=user_message,
            user_id=user_id,
        )
        if not wrote_user:
            logger.info(f"Skipped persisting turn because session '{session_id}' was deleted or expired.")
            return

        if assistant_message:
            self.repo.append_message(
                session_id=session_id,
                role=MessageRole.ASSISTANT,
                content=assistant_message,
                sources=sources_payload,
                model_used=model_used,
                user_id=user_id,
            )

    def get_history(
        self,
        session_id: str,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> List[ChatMessage]:
        """Retrieves persisted history for given session if caller is authorized."""
        return self.repo.get_history(
            session_id=session_id,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )

    def clear_history(
        self,
        session_id: str,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> bool:
        """Clears conversation history and marks tombstone if caller is authorized."""
        return self.repo.clear_history(
            session_id=session_id,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )

    def list_user_sessions(self, user_id: str) -> List[Dict[str, Any]]:
        """Lists active sessions owned by an authenticated guest."""
        return self.repo.list_user_sessions(user_id=user_id)

    def list_user_sessions_paginated(
        self,
        user_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[List[Dict[str, Any]], int]:
        """Lists active sessions owned by an authenticated guest with total count."""
        return self.repo.list_user_sessions_paginated(user_id=user_id, limit=limit, offset=offset)

    def list_anon_sessions_paginated(
        self,
        anon_token: Optional[str],
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[List[Dict[str, Any]], int]:
        """Lists active anonymous sessions bound to a valid HttpOnly session token."""
        return self.repo.list_anon_sessions_paginated(anon_token=anon_token, limit=limit, offset=offset)

    async def handle_chat(
        self,
        request: ChatRequest,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> ChatResponse:
        """Processes a chat turn with persistent history aggregation and RAG response."""
        session_id = self._prepare_session_and_history(
            request=request,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )

        response = await self.rag_pipeline.execute(request)

        sources_payload = [s.model_dump() for s in response.sources]
        self._persist_completed_turn(
            session_id=session_id,
            user_id=user_id,
            user_message=request.message,
            assistant_message=response.message,
            sources_payload=sources_payload,
            model_used=response.model_used,
        )

        return response

    async def handle_chat_stream(
        self,
        request: ChatRequest,
        user_id: Optional[str] = None,
        is_admin: bool = False,
        anon_token: Optional[str] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Streams RAG response tokens with persistent session recording.
        Interrupted, cancelled, or deleted-mid-flight streams never corrupt or resurrect SQLite history.
        """
        session_id = self._prepare_session_and_history(
            request=request,
            user_id=user_id,
            is_admin=is_admin,
            anon_token=anon_token,
        )

        yield {"type": "meta", "session_id": session_id}

        retrieval_query = (
            self.rag_pipeline.build_retrieval_query(request)
            if hasattr(self.rag_pipeline, "build_retrieval_query")
            else request.message
        )
        sources = self.rag_pipeline.retriever.get_relevant_chunks(
            query=retrieval_query,
            top_k=request.top_k,
        )
        if sources:
            yield {
                "type": "sources",
                "sources": [s.model_dump() for s in sources],
                "model_used": self.rag_pipeline.llm_service.provider_name,
            }

        collected_tokens: List[str] = []
        try:
            async for chunk in self.rag_pipeline.execute_stream_with_sources(request, sources):
                collected_tokens.append(chunk)
                yield {"type": "token", "text": chunk}
        except asyncio.CancelledError:
            logger.info(f"Streaming cancelled by client for session '{session_id}'; history preserved intact.")
            raise
        except LLMStreamInterruptedError as exc:
            logger.warning(f"Stream interrupted mid-response for session '{session_id}': {exc}")
            yield {
                "type": "error",
                "session_id": session_id,
                "partial": bool(collected_tokens),
                "message": str(exc),
            }
            return

        full_reply = clean_concierge_response("".join(collected_tokens)) if collected_tokens else ""
        is_fallback_reply = full_reply.startswith(
            "Official hotel documentation excerpts have been retrieved from the Knowledge Base"
        )
        override_name = getattr(self.rag_pipeline.llm_service, "_last_used_model_name", None)
        model_label = (
            override_name
            if (isinstance(override_name, str) and override_name)
            else str(self.rag_pipeline.llm_service.provider_name)
        )
        if is_fallback_reply and "fallback" not in model_label.lower() and "mock" not in model_label.lower():
            model_label = f"{model_label} [fallback]"

        if full_reply:
            self._persist_completed_turn(
                session_id=session_id,
                user_id=user_id,
                user_message=request.message,
                assistant_message=full_reply,
                sources_payload=[s.model_dump() for s in sources],
                model_used=model_label,
            )

        yield {"type": "done", "session_id": session_id, "model_used": model_label}
