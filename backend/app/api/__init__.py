"""API package containing all FastAPI route controllers."""
from app.api.audit import router as audit_router
from app.api.chat import router as chat_router
from app.api.feedback import router as feedback_router
from app.api.health import router as health_router
from app.api.hotel_info import router as hotel_info_router
from app.api.inquiries import router as inquiries_router

__all__ = [
    "audit_router",
    "chat_router",
    "feedback_router",
    "health_router",
    "hotel_info_router",
    "inquiries_router",
]
