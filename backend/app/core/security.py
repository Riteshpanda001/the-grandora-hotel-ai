"""
Security, Internal API Key validation (constant-time), and CORS helpers.
Internal API key authentication identifies the trusted Express BFF gateway
and NEVER bypasses Supabase user authentication or RBAC authorization.
"""

import hmac
from datetime import datetime
from typing import Optional, Tuple
from fastapi import Security, HTTPException, status
from fastapi.security.api_key import APIKeyHeader
from app.core.config import get_settings, DEFAULT_INSECURE_API_KEY

API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False)


async def verify_api_key(api_key: str = Security(API_KEY_HEADER)) -> str:
    """
    Validates internal gateway X-API-Key header using constant-time comparison
    when REQUIRE_API_KEY is enabled (or rejects unconfigured/default keys securely).
    """
    settings = get_settings()
    if not settings.REQUIRE_API_KEY:
        return "api-key-disabled"

    expected = (settings.API_KEY or "").strip()
    if (
        not expected
        or "replace-with" in expected
        or (settings.is_production and expected == DEFAULT_INSECURE_API_KEY)
    ):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal API key enforcement is enabled but API_KEY is not securely configured.",
        )

    if not api_key or not api_key.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing 'X-API-Key' authentication header.",
        )

    if not hmac.compare_digest(api_key.strip().encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid 'X-API-Key' provided.",
        )

    return "verified-internal-gateway"


def validate_date_range_filters(
    date_from: Optional[str],
    date_to: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    """
    Validates optional ISO YYYY-MM-DD lower/upper date filter bounds and ensures dateFrom <= dateTo.
    Raises HTTP 422 on malformed dates or inverted ranges.
    """
    clean_from = date_from.strip() if date_from and date_from.strip() else None
    clean_to = date_to.strip() if date_to and date_to.strip() else None

    parsed_from = None
    parsed_to = None

    for label, value in (("dateFrom", clean_from), ("dateTo", clean_to)):
        if value is not None:
            if len(value) != 10:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Date filter '{label}' must follow YYYY-MM-DD format.",
                )
            try:
                parsed = datetime.strptime(value, "%Y-%m-%d").date()
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Date filter '{label}' must follow YYYY-MM-DD format.",
                )
            if label == "dateFrom":
                parsed_from = parsed
            else:
                parsed_to = parsed

    if parsed_from is not None and parsed_to is not None and parsed_from > parsed_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Start date (dateFrom) cannot be later than end date (dateTo).",
        )

    return clean_from, clean_to
