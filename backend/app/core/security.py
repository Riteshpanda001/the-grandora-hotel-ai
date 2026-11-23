"""
Security, API Key validation, and CORS helpers.
"""

from fastapi import Security, HTTPException, status
from fastapi.security.api_key import APIKeyHeader
from app.core.config import get_settings

API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False)


async def verify_api_key(api_key: str = Security(API_KEY_HEADER)) -> str:
    """
    Validates X-API-Key header if REQUIRE_API_KEY is enabled in settings.
    If REQUIRE_API_KEY is False, allows request through.
    """
    settings = get_settings()
    if not settings.REQUIRE_API_KEY:
        return api_key or "anonymous"

    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing 'X-API-Key' authentication header."
        )

    if api_key != settings.API_KEY:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid 'X-API-Key' provided."
        )

    return api_key
