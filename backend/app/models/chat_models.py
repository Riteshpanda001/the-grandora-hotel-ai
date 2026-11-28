"""
Data contracts and schemas for chat, RAG, inquiries, and feedback endpoints.
"""

import re
from datetime import datetime, timezone
from enum import Enum
from typing import List, Optional, Dict, Any, Union
from pydantic import BaseModel, Field, model_validator, field_validator


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


class MessageRole(str, Enum):
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"


class SourceChunk(BaseModel):
    """Retrieved document chunk citation."""
    chunk_id: str = Field(..., description="Unique chunk identifier")
    document_name: str = Field(..., description="Filename of source document")
    page_number: Optional[int] = Field(None, description="Page number where chunk appears (1-indexed)")
    content: str = Field(..., description="Excerpt content from document")
    score: float = Field(..., description="Cosine similarity / relevance score (0.0 to 1.0)")
    metadata: Dict[str, Any] = Field(default_factory=dict, description="Additional document metadata")


class ChatMessage(BaseModel):
    """Single chat turn in history."""
    role: MessageRole = Field(..., description="Role of the sender")
    content: str = Field(..., description="Text content of the message")
    timestamp: datetime = Field(default_factory=_now_utc, description="Message timestamp")


class ChatRequest(BaseModel):
    """Payload for guest inquiries."""
    message: str = Field(..., min_length=1, max_length=2000, description="Guest question or request")
    session_id: Optional[str] = Field(None, description="Client session ID for ongoing conversation")
    conversation_history: Optional[List[ChatMessage]] = Field(None, description="Previous messages")
    history: Optional[List[Dict[str, Any]]] = Field(None, description="Alias for conversation_history from legacy clients")
    top_k: Optional[int] = Field(None, ge=1, le=10, description="Override number of chunks retrieved")
    stream: bool = Field(False, description="Whether to stream response tokens")

    @model_validator(mode="after")
    def unify_history(self) -> "ChatRequest":
        """Accepts either conversation_history or history."""
        if not self.conversation_history and self.history:
            parsed = []
            for item in self.history:
                if isinstance(item, dict) and "role" in item and "content" in item:
                    role_str = str(item["role"]).lower()
                    role = MessageRole.USER if role_str == "user" else MessageRole.ASSISTANT
                    parsed.append(ChatMessage(role=role, content=str(item["content"])))
            self.conversation_history = parsed
        return self


class ChatResponse(BaseModel):
    """AI Concierge response payload."""
    session_id: str = Field(..., description="Conversation session ID")
    message: str = Field(..., description="Concierge response text")
    reply: str = Field("", description="Alias for message matching legacy frontend expectations")
    sources: List[SourceChunk] = Field(default_factory=list, description="Referenced document sources")
    response_time_ms: float = Field(..., description="Total pipeline latency in milliseconds")
    model_used: str = Field(..., description="LLM provider and model name used")

    @model_validator(mode="after")
    def populate_reply_alias(self) -> "ChatResponse":
        if not self.reply:
            self.reply = self.message
        return self


class InquirySubmission(BaseModel):
    """Guest inquiry for reservation, rate confirmation, or event."""
    fullName: str = Field(..., min_length=2, max_length=100, description="Guest full name")
    email: str = Field(..., min_length=5, max_length=150, description="Guest email address")
    phone: Optional[str] = Field(None, max_length=30, description="Contact phone number")
    checkInDate: Optional[str] = Field(None, description="Check-in date YYYY-MM-DD")
    checkOutDate: Optional[str] = Field(None, description="Check-out date YYYY-MM-DD")
    guests: int = Field(2, ge=1, le=8, description="Number of guests")
    roomId: str = Field("deluxe-room", description="Selected room category identifier")
    inquiryType: str = Field("Reservation Inquiry", description="Category of inquiry")
    message: Optional[str] = Field("", max_length=1000, description="Guest notes or requests")

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        cleaned = v.strip()
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", cleaned):
            raise ValueError("Invalid email address format.")
        return cleaned


class InquiryConfirmation(BaseModel):
    """Acknowledgement of recorded guest inquiry."""
    referenceId: str = Field(..., description="Unique generated inquiry reference (e.g. GRD-XXXXXX)")
    statusLabel: str = Field("Pending Confirmation", description="Operational status")
    receivedAt: str = Field(..., description="ISO 8601 timestamp of reception")
    message: str = Field(..., description="Detailed acknowledgement statement")


class InquiryUpdate(BaseModel):
    """Admin update payload for an existing inquiry."""
    status: Optional[str] = Field(None, description="Updated status, e.g. Confirmed, Contacted, Archived")
    adminNotes: Optional[str] = Field(None, max_length=1000, description="Internal front desk or admin notes")
    assignedStaff: Optional[str] = Field(None, max_length=100, description="Staff member handling inquiry")


class InquiryStats(BaseModel):
    """Summary metrics of logged inquiries for management dashboard."""
    total: int = 0
    pending: int = 0
    confirmed: int = 0
    contacted: int = 0
    archived: int = 0


class FeedbackRequest(BaseModel):
    """Guest feedback on AI response."""
    session_id: str = Field(..., description="Session identifier")
    message_id: Optional[str] = Field(None, description="Specific message ID")
    rating: int = Field(..., ge=1, le=5, description="Guest rating from 1 to 5")
    comments: Optional[str] = Field(None, max_length=1000, description="Optional text feedback")


class FeedbackResponse(BaseModel):
    """Acknowledgement of feedback submission."""
    id: str = Field(..., description="Generated feedback ticket ID")
    status: str = Field("recorded", description="Status confirmation")
    message: str = Field(..., description="Confirmation message")
    created_at: datetime = Field(default_factory=_now_utc)


class HealthResponse(BaseModel):
    """Service health and diagnostics."""
    status: str = Field("healthy", description="Overall system health")
    service: str = Field("The Grandora Hotel RAG API")
    version: str = Field("1.0.0")
    vector_store_loaded: bool = Field(..., description="True if vector store index is active")
    total_documents: int = Field(0, description="Number of ingested knowledge base documents")
    total_chunks: int = Field(0, description="Number of embedded chunks in vector index")
    embedding_provider: str = Field(..., description="Active embeddings backend")
    llm_provider: str = Field(..., description="Active LLM provider backend")
    timestamp: datetime = Field(default_factory=_now_utc)


class IngestResponse(BaseModel):
    """Result of document ingestion pipeline."""
    status: str = Field("success")
    documents_processed: int = Field(..., description="Total documents parsed")
    total_chunks_created: int = Field(..., description="Total text chunks indexed")
    elapsed_seconds: float = Field(..., description="Time taken to parse and embed")
    details: List[str] = Field(default_factory=list, description="Per-file summary")
