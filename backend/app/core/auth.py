"""
Authentication and Role-Based Access Control (RBAC) Module for The Grandora Hotel.

Cryptographically verifies Supabase access tokens (signature, issuer, expiry, audience).
Enforces authoritative role claims from app_metadata or custom token claims.
NEVER trusts user_metadata or client-provided role parameters for authorization.
"""

from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt
from jwt import PyJWKClient, PyJWTError, ExpiredSignatureError, InvalidAudienceError, InvalidIssuerError, InvalidSignatureError

from app.core.config import get_settings
from app.core.logging_config import logger

# HTTP Bearer scheme (auto_error=False allows handling custom 401 messages)
bearer_scheme = HTTPBearer(auto_error=False)

# In-memory cached PyJWKClient instance per JWKS URL
_jwk_clients: Dict[str, PyJWKClient] = {}


class AuthenticatedUser(BaseModel):
    """Authoritative representation of an authenticated Supabase user."""
    id: str = Field(..., description="Unique Supabase user UUID (sub)")
    email: Optional[str] = Field(None, description="User's verified email address")
    role: str = Field("guest", description="Authoritative application role ('guest' or 'admin')")
    app_metadata: Dict[str, Any] = Field(default_factory=dict, description="Server-controlled app metadata")
    claims: Dict[str, Any] = Field(default_factory=dict, description="Full verified JWT claims")

    @property
    def is_admin(self) -> bool:
        """Determines if the user possesses authoritative administrator privileges."""
        return self.role.lower() == "admin"


def get_jwk_client(jwks_url: str) -> PyJWKClient:
    """Returns or creates a cached PyJWKClient for the given Supabase JWKS endpoint."""
    if jwks_url not in _jwk_clients:
        _jwk_clients[jwks_url] = PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=3600)
    return _jwk_clients[jwks_url]


def verify_supabase_token(token: str) -> AuthenticatedUser:
    """
    Cryptographically verifies a Supabase access token.
    Validates signature, expiration, issuer, and audience ('authenticated').
    Extracts authoritative role from app_metadata or token claim.
    Explicitly rejects user_metadata as an authorization source.
    """
    settings = get_settings()

    if not token or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 1. Parse unverified token header to inspect signing algorithm (alg) and key ID (kid)
    try:
        unverified_header = jwt.get_unverified_header(token)
    except Exception as e:
        logger.warning(f"Failed to parse JWT header: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token format.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    alg = unverified_header.get("alg", "HS256")
    if alg not in settings.SUPABASE_JWT_ALGORITHMS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Unsupported token signing algorithm '{alg}'.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 2. Resolve cryptographic key for signature verification
    verification_key: Any = None
    supabase_url = settings.SUPABASE_URL.strip().rstrip("/")

    if alg in ["RS256", "ES256"]:
        # Asymmetric keys via Supabase JWKS
        if not supabase_url:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Supabase URL is not configured for JWKS asymmetric signature verification.",
            )
        jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
        try:
            jwks_client = get_jwk_client(jwks_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            verification_key = signing_key.key
        except Exception as e:
            logger.error(f"Failed to fetch JWKS key for token: {e}")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unable to verify token signature against Supabase JWKS.",
                headers={"WWW-Authenticate": "Bearer"},
            )
    else:
        # Symmetric HS256 secret (Project JWT Secret or Secret Key fallback)
        secret = settings.SUPABASE_JWT_SECRET.strip() or settings.SECRET_KEY.strip()
        if not secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Supabase JWT secret is not configured for HS256 signature verification.",
            )
        verification_key = secret

    # 3. Cryptographic Verification
    # Expected audience for Supabase user sessions is 'authenticated'
    expected_aud = settings.SUPABASE_JWT_AUDIENCE
    expected_iss = f"{supabase_url}/auth/v1" if supabase_url and "your-project-id" not in supabase_url else None

    decode_options = {
        "verify_signature": True,
        "verify_exp": True,
        "verify_aud": bool(expected_aud),
        "verify_iss": bool(expected_iss),
    }

    try:
        payload = jwt.decode(
            token,
            key=verification_key,
            algorithms=[alg],
            audience=expected_aud if expected_aud else None,
            issuer=expected_iss if expected_iss else None,
            options=decode_options,
        )
    except ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\", error_description=\"The token has expired\""},
        )
    except InvalidAudienceError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token audience. Expected 'authenticated'.",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\", error_description=\"Invalid audience\""},
        )
    except InvalidIssuerError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer.",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\", error_description=\"Invalid issuer\""},
        )
    except InvalidSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid cryptographic token signature.",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\", error_description=\"Invalid signature\""},
        )
    except PyJWTError as e:
        logger.warning(f"JWT verification error: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token validation failed.",
            headers={"WWW-Authenticate": "Bearer error=\"invalid_token\""},
        )

    # 4. Authoritative Role Resolution
    # CRITICAL: user_metadata is user-editable and MUST NEVER be used for authorization!
    app_metadata = payload.get("app_metadata") or {}
    if not isinstance(app_metadata, dict):
        app_metadata = {}

    # Extract role strictly from app_metadata or custom access token claims
    raw_role = app_metadata.get("role") or payload.get("user_role")
    if not raw_role and isinstance(app_metadata.get("roles"), list) and app_metadata["roles"]:
        raw_role = app_metadata["roles"][0]
    if not raw_role:
        raw_role = "guest"

    if not isinstance(raw_role, str):
        role = "guest"
    else:
        role = raw_role.strip().lower()

    # Safety: enforce binary guest/admin domain
    if role != "admin":
        role = "guest"

    user_id = str(payload.get("sub", "")).strip()
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token payload is missing subject identifier (sub).",
            headers={"WWW-Authenticate": "Bearer"},
        )

    email = payload.get("email")
    if email and isinstance(email, str):
        email = email.strip()

    return AuthenticatedUser(
        id=user_id,
        email=email,
        role=role,
        app_metadata=app_metadata,
        claims=payload,
    )


# -----------------------------------------------------------------------------
# FastAPI Dependencies
# -----------------------------------------------------------------------------

async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)
) -> AuthenticatedUser:
    """
    FastAPI dependency requiring any valid authenticated user (guest or admin).
    Returns HTTP 401 Unauthorized if token is missing, invalid, or expired.
    """
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token in the Authorization header.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_supabase_token(credentials.credentials)


async def require_admin(
    current_user: AuthenticatedUser = Depends(get_current_user)
) -> AuthenticatedUser:
    """
    FastAPI dependency requiring authoritative administrator privileges.
    Returns HTTP 401 if unauthenticated, and HTTP 403 Forbidden if user is a guest.
    """
    if not current_user.is_admin:
        logger.warning(
            f"Unauthorized administrative access attempt by user '{current_user.id}' "
            f"({current_user.email or 'no email'}) with role '{current_user.role}'"
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required. Your account does not possess management permissions.",
        )
    return current_user


async def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)
) -> Optional[AuthenticatedUser]:
    """
    Optional user dependency. Returns AuthenticatedUser if valid token is provided, None otherwise.
    Never raises 401 for absent credentials (useful for public submission endpoints).
    """
    if not credentials or not credentials.credentials:
        return None
    try:
        return verify_supabase_token(credentials.credentials)
    except HTTPException:
        return None
