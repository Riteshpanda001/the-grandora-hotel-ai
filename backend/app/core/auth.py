"""
Authentication and Role-Based Access Control (RBAC) Module for The Grandora Hotel.

Cryptographically verifies Supabase access tokens (signature, issuer, expiry, audience, subject).
- Asymmetric ES256/RS256 via configured Supabase JWKS with timeout & key-rotation refresh.
- NEVER falls back to application SECRET_KEY for HS256 JWT verification.
- NEVER trusts token-provided JWKS URLs (jku/x5u) or untrusted user_metadata.
- Supports server-side Supabase user lookup or trusted Custom Access Token Hook email verification.
"""

import threading
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import (
    ExpiredSignatureError,
    InvalidAudienceError,
    InvalidIssuerError,
    InvalidSignatureError,
    PyJWKClient,
    PyJWKClientError,
    PyJWTError,
)
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.logging_config import logger

bearer_scheme = HTTPBearer(auto_error=False)

_jwk_clients: Dict[str, PyJWKClient] = {}
_jwk_lock = threading.Lock()


class AuthenticatedUser(BaseModel):
    """Authoritative representation of an authenticated Supabase user."""

    id: str = Field(..., description="Unique Supabase user UUID (sub)")
    email: Optional[str] = Field(None, description="User's email address claim")
    email_verified: bool = Field(
        False,
        description="True only when trusted server-side claim or lookup confirms verified email",
    )
    role: str = Field("guest", description="Authoritative application role ('guest' or 'admin')")
    app_metadata: Dict[str, Any] = Field(default_factory=dict, description="Server-controlled app metadata")
    claims: Dict[str, Any] = Field(default_factory=dict, description="Full verified JWT claims")

    @property
    def is_admin(self) -> bool:
        """Determines if the user possesses authoritative administrator privileges."""
        return self.role.lower() == "admin"


def _validate_configured_jwks_url(jwks_url: str, require_https: bool = False) -> str:
    cleaned = (jwks_url or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWKS URL is not configured for signature verification.",
        )
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("https", "http") or not parsed.netloc or "your-project-id" in cleaned:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWKS URL configuration is invalid.",
        )
    if require_https and parsed.scheme != "https":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWKS URL must use HTTPS in production.",
        )
    return cleaned


def get_jwk_client(jwks_url: str) -> PyJWKClient:
    """Thread-safe factory for PyJWKClient with explicit HTTP timeout and short rotation lifespan."""
    with _jwk_lock:
        if jwks_url not in _jwk_clients:
            _jwk_clients[jwks_url] = PyJWKClient(
                jwks_url,
                cache_jwk_set=True,
                lifespan=300,
                timeout=5,
                headers={"User-Agent": "GrandoraHotelBackend/1.0"},
            )
        return _jwk_clients[jwks_url]


def reset_jwk_clients() -> None:
    """Clears cached JWKS clients (useful in tests or manual key rotation)."""
    with _jwk_lock:
        _jwk_clients.clear()


def _resolve_signing_key_with_rotation(jwks_url: str, token: str) -> Any:
    """Fetches signing key from cached JWKS and refreshes once on unknown key ID (rotation)."""
    jwks_client = get_jwk_client(jwks_url)
    try:
        return jwks_client.get_signing_key_from_jwt(token).key
    except PyJWKClientError:
        # Handle key rotation: force a single refresh before rejecting
        jwks_client.get_jwk_set(refresh=True)
        return jwks_client.get_signing_key_from_jwt(token).key


def _resolve_authoritative_role(payload: Dict[str, Any], app_metadata: Dict[str, Any]) -> str:
    """
    Resolves role strictly from trusted app_metadata or Custom Access Token Hook claims.
    Checks both `app_metadata.role`, custom `user_role`, and ALL elements of `app_metadata.roles`.
    NEVER inspects `user_metadata`.
    """
    roles_list: List[str] = []
    raw_roles = app_metadata.get("roles")
    if isinstance(raw_roles, list):
        roles_list = [str(r).strip().lower() for r in raw_roles if isinstance(r, str) and r.strip()]

    if "admin" in roles_list:
        return "admin"

    for candidate in (app_metadata.get("role"), payload.get("user_role")):
        if isinstance(candidate, str) and candidate.strip().lower() == "admin":
            return "admin"

    return "guest"


def verify_supabase_token(token: str) -> AuthenticatedUser:
    """
    Cryptographically verifies a Supabase access token.
    Validates signature, expiration, issuer, audience ('authenticated'), subject, and algorithm.
    Explicitly rejects 'none', HS256 fallback to SECRET_KEY, untrusted header JWKS URLs,
    and user_metadata authorization claims.
    """
    settings = get_settings()

    if not token or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 1. Parse unverified header strictly for algorithm & kid inspection (never honor jku/x5u)
    try:
        unverified_header = jwt.get_unverified_header(token)
    except Exception as e:
        logger.warning(f"Failed to parse JWT header: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token format.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if unverified_header.get("jku") or unverified_header.get("x5u"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Untrusted token key-source header parameter is prohibited.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    raw_alg = unverified_header.get("alg")
    if not isinstance(raw_alg, str) or not raw_alg.strip() or raw_alg.strip().lower() == "none":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsigned or missing token signing algorithm is prohibited.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    alg = raw_alg.strip().upper()
    configured_alg = settings.SUPABASE_JWT_ALGORITHM.strip().upper()
    allowed_algorithms = [configured_alg] if configured_alg else [a.strip().upper() for a in settings.SUPABASE_JWT_ALGORITHMS]
    allowed_algorithms = [a for a in allowed_algorithms if a and a != "NONE"]

    if not allowed_algorithms:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Authentication signing algorithms are not configured.",
        )

    if alg not in allowed_algorithms:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Unsupported token signing algorithm '{alg}'.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 2. Resolve cryptographic key from trusted backend configuration only
    verification_key: Any = None
    supabase_url = settings.SUPABASE_URL.strip().rstrip("/")

    if alg in ("RS256", "ES256"):
        raw_jwks_url = settings.SUPABASE_JWKS_URL.strip() or (
            f"{supabase_url}/auth/v1/.well-known/jwks.json" if supabase_url else ""
        )
        jwks_url = _validate_configured_jwks_url(raw_jwks_url, require_https=settings.is_production)
        try:
            verification_key = _resolve_signing_key_with_rotation(jwks_url, token)
        except Exception as e:
            logger.error(f"Failed to fetch JWKS key for token ({type(e).__name__})")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unable to verify token signature against Supabase JWKS.",
                headers={"WWW-Authenticate": "Bearer"},
            )
    elif alg == "HS256":
        # Strictly require explicit SUPABASE_JWT_SECRET; NEVER fall back to application SECRET_KEY
        secret = (settings.SUPABASE_JWT_SECRET or "").strip()
        if not secret or "your-supabase-jwt-secret" in secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Supabase JWT secret is not configured for HS256 verification.",
            )
        verification_key = secret
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Unsupported token signing algorithm '{alg}'.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 3. Cryptographic Verification
    expected_aud = (settings.SUPABASE_JWT_AUDIENCE or "").strip()
    if not expected_aud:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWT audience is not configured.",
        )

    configured_iss = settings.SUPABASE_JWT_ISSUER.strip().rstrip("/")
    expected_iss = (
        configured_iss
        if configured_iss and "your-project-id" not in configured_iss
        else (f"{supabase_url}/auth/v1" if supabase_url and "your-project-id" not in supabase_url else None)
    )

    if settings.is_production and not expected_iss:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase JWT issuer is not configured for production verification.",
        )

    decode_options = {
        "verify_signature": True,
        "verify_exp": True,
        "verify_aud": True,
        "verify_iss": bool(expected_iss),
        "require": ["exp", "sub"],
    }

    try:
        payload = jwt.decode(
            token,
            key=verification_key,
            algorithms=[alg],
            audience=expected_aud,
            issuer=expected_iss if expected_iss else None,
            options=decode_options,
        )
    except ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token", error_description="The token has expired"'},
        )
    except InvalidAudienceError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token audience. Expected 'authenticated'.",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token", error_description="Invalid audience"'},
        )
    except InvalidIssuerError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer.",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token", error_description="Invalid issuer"'},
        )
    except InvalidSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid cryptographic token signature.",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token", error_description="Invalid signature"'},
        )
    except PyJWTError as e:
        logger.warning(f"JWT verification error ({type(e).__name__})")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token validation failed.",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        )

    # 4. Authoritative Role & Subject Extraction
    app_metadata = payload.get("app_metadata") or {}
    if not isinstance(app_metadata, dict):
        app_metadata = {}

    role = _resolve_authoritative_role(payload, app_metadata)

    user_id = str(payload.get("sub", "")).strip()
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token payload is missing subject identifier (sub).",
            headers={"WWW-Authenticate": "Bearer"},
        )

    email = payload.get("email")
    email = email.strip() if isinstance(email, str) and email.strip() else None

    # Only trust top-level or app_metadata verification claims; never trust user_metadata
    is_anonymous = bool(payload.get("is_anonymous", False))
    raw_verified = payload.get("email_verified") if "email_verified" in payload else app_metadata.get("email_verified")
    email_verified = bool(email and (raw_verified is True) and not is_anonymous)

    return AuthenticatedUser(
        id=user_id,
        email=email,
        email_verified=email_verified,
        role=role,
        app_metadata=app_metadata,
        claims=payload,
    )


async def resolve_verified_email_status(user: AuthenticatedUser) -> bool:
    """
    Confirms whether the authenticated user has a server-verified email address:
    1. Accepts explicit trusted claim (`email_verified=true` at top level / app_metadata,
       e.g., via Supabase Custom Access Token Hook), rejecting anonymous sessions.
    2. Otherwise, if privileged Supabase server key (`SUPABASE_SECRET_KEY` / legacy key)
       is configured, verifies `email_confirmed_at` directly via Supabase Auth Admin API.
    """
    if not user.email or bool(user.claims.get("is_anonymous", False)):
        return False

    if user.email_verified:
        return True

    settings = get_settings()
    supabase_url = settings.SUPABASE_URL.strip().rstrip("/")
    admin_key = (settings.SUPABASE_SECRET_KEY or settings.SUPABASE_SERVICE_ROLE_KEY or "").strip()
    if (
        not supabase_url
        or "your-project-id" in supabase_url
        or not admin_key
        or "your-supabase-" in admin_key
    ):
        return False

    is_legacy_jwt = admin_key.startswith("eyJ") and admin_key.count(".") == 2
    headers = {"apikey": admin_key, "Accept": "application/json"}
    if is_legacy_jwt:
        headers["Authorization"] = f"Bearer {admin_key}"

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{supabase_url}/auth/v1/admin/users/{user.id}", headers=headers)
            if resp.status_code != 200:
                return False
            data = resp.json()
            user_obj = data.get("user", data) if isinstance(data, dict) else {}
            confirmed_at = user_obj.get("email_confirmed_at")
            remote_email = str(user_obj.get("email") or "").strip().lower()
            return bool(confirmed_at and remote_email == user.email.strip().lower())
    except Exception as exc:
        logger.warning(f"Supabase admin verification lookup failed ({type(exc).__name__})")
        return False


# -----------------------------------------------------------------------------
# FastAPI Dependencies
# -----------------------------------------------------------------------------

async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """Requires a valid authenticated user (guest or admin); returns HTTP 401 otherwise."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token in the Authorization header.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_supabase_token(credentials.credentials)


async def require_admin(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    """Requires authoritative admin role; returns HTTP 401 unauthenticated or 403 guest."""
    if not current_user.is_admin:
        logger.warning(
            f"Unauthorized administrative access attempt by user '{current_user.id}' with role '{current_user.role}'"
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required. Your account does not possess management permissions.",
        )
    return current_user


async def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Optional[AuthenticatedUser]:
    """
    Parses optional authentication header for public-optional routes.
    Invalid tokens raise HTTP 401 rather than silently degrading.
    """
    if not credentials or not credentials.credentials:
        return None
    return verify_supabase_token(credentials.credentials)
