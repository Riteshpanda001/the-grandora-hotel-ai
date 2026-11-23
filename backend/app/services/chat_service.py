"""
Chat conversation management service.
Handles session memory, conversation history, and invokes the RAG pipeline.
"""

import time
import uuid
from typing import Dict, List, Optional
from app.models.chat_models import ChatRequest, ChatResponse, ChatMessage, MessageRole
from app.rag.rag_pipeline import RAGPipeline
from app.core.logging_config import logger


class ChatService:
    """Manages chat sessions and coordinates conversations with the RAG pipeline."""

    def __init__(self, rag_pipeline: RAGPipeline):
        self.rag_pipeline = rag_pipeline
        # In-memory session store: session_id -> list of ChatMessage
        self._sessions: Dict[str, List[ChatMessage]] = {}
        self._last_active: Dict[str, float] = {}

    def get_or_create_session(self, session_id: Optional[str] = None) -> str:
        """Returns valid session_id, creating a new UUID if omitted or expired."""
        if not session_id or session_id not in self._sessions:
            new_id = session_id or f"grandora_{uuid.uuid4().hex[:12]}"
            self._sessions[new_id] = []
            self._last_active[new_id] = time.time()
            return new_id
        self._last_active[session_id] = time.time()
        return session_id

    def get_history(self, session_id: str) -> List[ChatMessage]:
        """Retrieves history for given session."""
        return self._sessions.get(session_id, [])

    def clear_history(self, session_id: str) -> bool:
        """Clears conversation history for given session."""
        if session_id in self._sessions:
            self._sessions[session_id] = []
            return True
        return False

    async def handle_chat(self, request: ChatRequest) -> ChatResponse:
        """Processes a chat turn with history aggregation and RAG response."""
        session_id = self.get_or_create_session(request.session_id)
        request.session_id = session_id

        # Merge client provided history with server session history if needed
        existing_history = self._sessions.get(session_id, [])
        if not request.conversation_history and existing_history:
            request.conversation_history = list(existing_history)

        # Add user message to session history
        user_msg = ChatMessage(role=MessageRole.USER, content=request.message)
        self._sessions[session_id].append(user_msg)

        # Execute RAG pipeline
        response = await self.rag_pipeline.execute(request)

        # Add assistant response to session history
        assistant_msg = ChatMessage(role=MessageRole.ASSISTANT, content=response.message)
        self._sessions[session_id].append(assistant_msg)

        # Keep history to max 20 messages per session
        if len(self._sessions[session_id]) > 20:
            self._sessions[session_id] = self._sessions[session_id][-20:]

        return response
