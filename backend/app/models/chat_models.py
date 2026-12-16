"""
Data contracts and schemas for chat, RAG, inquiries, and feedback endpoints.
Includes strict server-side input validation and sanitization.
"""

import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from enum import Enum
from typing import List, Optional, Dict, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, Field, model_validator, field_validator
from app.core.config import get_settings


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _get_hotel_today() -> date:
    """Returns today's local calendar date in the configured hotel timezone (Asia/Kolkata)."""
    tz_name = (get_settings().HOTEL_TIMEZONE or "Asia/Kolkata").strip() or "Asia/Kolkata"
    try:
        tz = ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=5, minutes=30))
    return datetime.now(tz).date()


def _strip_control_chars(value: str) -> str:
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()


def _is_valid_name_char(ch: str) -> bool:
    """Allows Unicode letters, combining marks (for Indic/international scripts), spaces, hyphens, apostrophes, periods."""
    if ch in (" ", "-", "'", "’", "."):
        return True
    cat = unicodedata.category(ch)
    return cat.startswith(("L", "M"))


SUPPORTED_CONCIERGE_LANGUAGES = ("English", "Hindi", "Odia", "Bengali", "Telugu")
_LANGUAGE_CANONICAL_MAP = {lang.lower(): lang for lang in SUPPORTED_CONCIERGE_LANGUAGES}

OFFICIAL_ROOM_LIMITS: Dict[str, int] = {
    "deluxe-room": 3,
    "premium-room": 3,
    "executive-suite": 3,
    "luxury-suite": 4,
    "family-room": 4,
    "presidential-suite": 4,  # Legacy alias retained for backwards test compatibility
}

# Documented event/concierge capacities (Grand Banquet Hall: 200; Conference Hall: 50)
PRIVATE_EVENT_MAX_GUESTS = 200
CONCIERGE_REQUEST_MAX_GUESTS = 20

ALLOWED_INQUIRY_TYPES = {
    "Reservation Inquiry",
    "Rate Confirmation",
    "Private Event",
    "Concierge Request",
    "Suite Reservation",
}

CANONICAL_INQUIRY_STATUSES: Dict[str, str] = {
    "pending": "Pending Confirmation",
    "pending confirmation": "Pending Confirmation",
    "contacted": "Contacted",
    "confirmed": "Confirmed",
    "archived": "Archived",
}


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
    sources: List[Dict[str, Any]] = Field(default_factory=list, description="Attached source citations")
    timestamp: datetime = Field(default_factory=_now_utc, description="Message timestamp")


class ChatRequest(BaseModel):
    """Payload for guest AI concierge queries."""
    message: str = Field(..., min_length=1, max_length=2000, description="Guest question or request")
    session_id: Optional[str] = Field(None, max_length=128, description="Client session ID for ongoing conversation")
    conversation_history: Optional[List[ChatMessage]] = Field(None, description="Previous messages")
    history: Optional[List[Dict[str, Any]]] = Field(None, description="Alias for conversation_history")
    top_k: Optional[int] = Field(None, ge=1, le=10, description="Override number of chunks retrieved")
    preferred_language: str = Field("English", description="Preferred guest response language")
    stream: bool = Field(False, description="Whether to stream response tokens")

    @field_validator("preferred_language")
    @classmethod
    def validate_preferred_language(cls, v: str) -> str:
        cleaned = _strip_control_chars(v or "English")
        canonical = _LANGUAGE_CANONICAL_MAP.get(cleaned.lower())
        if not canonical:
            allowed = ", ".join(SUPPORTED_CONCIERGE_LANGUAGES)
            raise ValueError(f"Unsupported language preference '{cleaned}'. Supported options: {allowed}.")
        return canonical

    @field_validator("message")
    @classmethod
    def clean_message(cls, v: str) -> str:
        cleaned = _strip_control_chars(v)
        if not cleaned:
            raise ValueError("Please enter a valid message.")
        return cleaned

    @field_validator("session_id")
    @classmethod
    def validate_session_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not re.match(r"^[a-zA-Z0-9_-]{1,128}$", cleaned):
            raise ValueError("Invalid session_id format.")
        return cleaned

    @model_validator(mode="after")
    def unify_history(self) -> "ChatRequest":
        """Accepts either conversation_history or history, capped at 20 turns."""
        if not self.conversation_history and self.history:
            parsed = []
            for item in self.history[-20:]:
                if isinstance(item, dict) and "role" in item and "content" in item:
                    role_str = str(item["role"]).lower()
                    role = MessageRole.USER if role_str == "user" else MessageRole.ASSISTANT
                    content = _strip_control_chars(str(item["content"]))[:2000]
                    if content:
                        parsed.append(ChatMessage(role=role, content=content))
            self.conversation_history = parsed
        elif self.conversation_history and len(self.conversation_history) > 20:
            self.conversation_history = self.conversation_history[-20:]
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
    guests: int = Field(2, ge=1, le=PRIVATE_EVENT_MAX_GUESTS, description="Number of guests")
    roomId: str = Field("deluxe-room", description="Selected room category identifier")
    inquiryType: str = Field("Reservation Inquiry", description="Category of inquiry")
    message: Optional[str] = Field("", max_length=1000, description="Guest notes or requests")

    @field_validator("fullName")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        cleaned = re.sub(r"\s+", " ", _strip_control_chars(v)).strip()
        if len(cleaned) < 2 or len(cleaned) > 100:
            raise ValueError("Please provide a valid full name between 2 and 100 characters.")
        if any(ch.isdigit() for ch in cleaned):
            raise ValueError("Full name cannot contain numbers.")
        if not all(_is_valid_name_char(ch) for ch in cleaned):
            raise ValueError("Full name contains unsupported characters.")
        letter_count = sum(1 for ch in cleaned if ch.isalpha())
        if letter_count < 2:
            raise ValueError("Full name must contain at least 2 valid letters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        cleaned = _strip_control_chars(v).lower()
        if (
            len(cleaned) < 5
            or len(cleaned) > 150
            or ".." in cleaned
            or not re.match(r"^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$", cleaned)
            or len(cleaned.rsplit(".", 1)[-1]) < 2
        ):
            raise ValueError("Please enter a valid email address.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def validate_phone_format(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = re.sub(r"\s+", " ", _strip_control_chars(v)).strip()
        if not cleaned:
            return ""
        if len(cleaned) > 30:
            raise ValueError("Phone number must be 30 characters or fewer.")
        if not re.match(r"^[+\d\s().-]+$", cleaned):
            raise ValueError("Phone number may contain only digits, spaces, '+', '(', ')', '.', and '-'.")
        if "+" in cleaned and (not cleaned.startswith("+") or cleaned.count("+") > 1):
            raise ValueError("Country code '+' may appear only at the start of the phone number.")
        digits = re.sub(r"\D", "", cleaned)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("Phone number must contain between 7 and 15 digits.")
        return cleaned

    @field_validator("guests", mode="before")
    @classmethod
    def reject_non_integer_guests(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("Guest count must be a whole number.")
        if isinstance(v, float) and not v.is_integer():
            raise ValueError("Guest count must be a whole number.")
        if isinstance(v, str):
            stripped = v.strip()
            if not re.match(r"^-?\d+$", stripped):
                raise ValueError("Guest count must be a valid whole number.")
        return v

    @field_validator("roomId")
    @classmethod
    def validate_room_id(cls, v: str) -> str:
        cleaned = _strip_control_chars(v).lower()
        if cleaned not in OFFICIAL_ROOM_LIMITS:
            raise ValueError(f"Unsupported room category '{v}'.")
        return cleaned

    @field_validator("inquiryType")
    @classmethod
    def validate_inquiry_type(cls, v: str) -> str:
        cleaned = _strip_control_chars(v)
        if cleaned not in ALLOWED_INQUIRY_TYPES:
            raise ValueError(f"Unsupported inquiry type '{v}'.")
        return cleaned

    @field_validator("message")
    @classmethod
    def clean_notes(cls, v: Optional[str]) -> str:
        return _strip_control_chars(v or "")

    @field_validator("checkInDate", "checkOutDate")
    @classmethod
    def normalize_optional_date(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        try:
            datetime.strptime(cleaned, "%Y-%m-%d")
        except ValueError:
            raise ValueError("Dates must follow YYYY-MM-DD format.")
        return cleaned

    @model_validator(mode="after")
    def validate_stay_rules(self) -> "InquirySubmission":
        today = _get_hotel_today()
        ci_date: Optional[date] = None
        co_date: Optional[date] = None

        if self.checkInDate:
            ci_date = datetime.strptime(self.checkInDate, "%Y-%m-%d").date()
            if ci_date < today:
                raise ValueError("Check-in date cannot be in the past.")

        if self.checkOutDate:
            co_date = datetime.strptime(self.checkOutDate, "%Y-%m-%d").date()
            if co_date <= today and not ci_date:
                raise ValueError("Check-out date must be in the future.")

        if ci_date and co_date:
            if co_date <= ci_date:
                raise ValueError("Check-out date must be after the check-in date.")
            if (co_date - ci_date).days > 90:
                raise ValueError("Online inquiries support stays up to 90 nights. For extended stays, please call the Front Desk (9692229676).")

        # Enforce documented occupancy limit for single-room inquiries vs event/concierge capacities
        if self.inquiryType in {"Reservation Inquiry", "Rate Confirmation", "Suite Reservation"}:
            max_allowed = OFFICIAL_ROOM_LIMITS.get(self.roomId, 4)
            if self.guests > max_allowed:
                raise ValueError(
                    f"Maximum occupancy for {self.roomId.replace('-', ' ').title()} is {max_allowed} guests. "
                    "For larger groups, please submit a Private Event inquiry or contact Front Desk (9692229676)."
                )
        elif self.inquiryType == "Private Event":
            if self.guests > PRIVATE_EVENT_MAX_GUESTS:
                raise ValueError(
                    f"Grand Banquet Hall accommodates up to {PRIVATE_EVENT_MAX_GUESTS} guests "
                    "(Conference Hall up to 50 guests). Please contact Front Desk (9692229676) for larger events."
                )
        elif self.inquiryType == "Concierge Request":
            if self.guests > CONCIERGE_REQUEST_MAX_GUESTS:
                raise ValueError(
                    f"Concierge inquiries support up to {CONCIERGE_REQUEST_MAX_GUESTS} guests. "
                    "For group functions or banquets up to 200 guests, please select Private Event."
                )

        return self


class InquiryConfirmation(BaseModel):
    """Acknowledgement of recorded guest inquiry."""
    referenceId: str = Field(..., description="Unique generated inquiry reference (e.g. GRD-XXXXXX)")
    statusLabel: str = Field("Pending Confirmation", description="Operational status")
    receivedAt: str = Field(..., description="ISO 8601 timestamp of reception")
    message: str = Field(..., description="Detailed acknowledgement statement")
    claimToken: Optional[str] = Field(
        None,
        description="One-time cryptographic claim token issued only for anonymous submissions",
    )


class InquiryUpdate(BaseModel):
    """Admin update payload for an existing inquiry."""
    status: Optional[str] = Field(None, description="Updated status: Pending Confirmation, Contacted, Confirmed, or Archived")
    adminNotes: Optional[str] = Field(None, max_length=1000, description="Internal front desk or admin notes")
    assignedStaff: Optional[str] = Field(None, max_length=100, description="Staff member handling inquiry")

    @field_validator("status")
    @classmethod
    def validate_status_value(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        key = v.strip().lower()
        canonical = CANONICAL_INQUIRY_STATUSES.get(key)
        if not canonical:
            raise ValueError("Status must be one of: Pending Confirmation, Contacted, Confirmed, Archived.")
        return canonical

    @field_validator("adminNotes", "assignedStaff")
    @classmethod
    def sanitize_admin_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_control_chars(v)


class InquiryStats(BaseModel):
    """Summary metrics of logged inquiries for management dashboard."""
    total: int = 0
    pending: int = 0
    confirmed: int = 0
    contacted: int = 0
    archived: int = 0


class FeedbackRequest(BaseModel):
    """Guest feedback on AI response."""
    session_id: str = Field(..., min_length=1, max_length=128, description="Session identifier")
    message_id: Optional[str] = Field(None, max_length=128, description="Specific message ID")
    rating: int = Field(..., ge=1, le=5, description="Guest rating from 1 to 5")
    comments: Optional[str] = Field(None, max_length=1000, description="Optional text feedback")

    @field_validator("session_id")
    @classmethod
    def validate_feedback_session_id(cls, v: str) -> str:
        cleaned = _strip_control_chars(v)
        if not cleaned:
            raise ValueError("session_id cannot be empty or whitespace-only.")
        if not re.match(r"^[a-zA-Z0-9_-]{1,128}$", cleaned):
            raise ValueError("Invalid session_id format.")
        return cleaned

    @field_validator("message_id")
    @classmethod
    def validate_feedback_message_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _strip_control_chars(v)
        if not cleaned:
            return None
        if not re.match(r"^[a-zA-Z0-9_-]{1,128}$", cleaned):
            raise ValueError("Invalid message_id format.")
        return cleaned

    @field_validator("comments")
    @classmethod
    def sanitize_comments(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_control_chars(v)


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
    embedding_provider: Optional[str] = Field(None, description="Active embeddings backend (redacted on public health)")
    llm_provider: Optional[str] = Field(None, description="Active LLM provider backend (redacted on public health)")
    timestamp: datetime = Field(default_factory=_now_utc)


class IngestResponse(BaseModel):
    """Result of document ingestion pipeline."""
    status: str = Field("success")
    documents_processed: int = Field(..., description="Total documents parsed")
    total_chunks_created: int = Field(..., description="Total text chunks indexed")
    elapsed_seconds: float = Field(..., description="Time taken to parse and embed")
    details: List[str] = Field(default_factory=list, description="Per-file summary")
