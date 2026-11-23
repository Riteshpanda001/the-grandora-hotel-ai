"""API package with chat, health, and feedback routes."""
from app.api.health import router as health_router
from app.api.chat import router as chat_router
from app.api.feedback import router as feedback_router

__all__ = ["health_router", "chat_router", "feedback_router"]
