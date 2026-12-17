"""
Application configuration using pydantic-settings.
Dynamically resolves paths, validates security invariants in production,
and loads variables from backend/.env.
"""

import ipaddress
import json
from functools import lru_cache
from pathlib import Path
from typing import List, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

DEFAULT_INSECURE_SECRET_KEY = "grandora-super-secret-key-2026"
DEFAULT_INSECURE_API_KEY = "grandora-concierge-secret-api-key"
DEFAULT_TRUSTED_PROXIES = ["127.0.0.1", "::1"]


class Settings(BaseSettings):
    # App Information
    PROJECT_NAME: str = "The Grandora Hotel AI Concierge"
    PROJECT_VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    LOG_LEVEL: str = "INFO"
    HOTEL_TIMEZONE: str = "Asia/Kolkata"

    # Security, CORS, Trusted Proxies & Rate Limiting
    SECRET_KEY: str = DEFAULT_INSECURE_SECRET_KEY
    API_KEY: str = DEFAULT_INSECURE_API_KEY
    REQUIRE_API_KEY: bool = False
    CORS_ORIGINS: List[str] = DEFAULT_CORS_ORIGINS
    TRUSTED_PROXIES: List[str] = DEFAULT_TRUSTED_PROXIES
    MAX_REQUEST_BODY_BYTES: int = 1_048_576  # 1 MiB
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_CHAT_PER_MIN: int = 30
    RATE_LIMIT_INQUIRY_PER_MIN: int = 15
    RATE_LIMIT_FEEDBACK_PER_MIN: int = 20

    # Supabase Auth & RBAC (Preserved; defaults to asymmetric JWKS verification)
    SUPABASE_URL: str = ""
    SUPABASE_JWKS_URL: str = ""
    SUPABASE_JWT_ISSUER: str = ""
    SUPABASE_SECRET_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_AUDIENCE: str = "authenticated"
    SUPABASE_JWT_ALGORITHM: str = ""
    SUPABASE_JWT_ALGORITHMS: List[str] = ["ES256", "RS256"]

    # LLM Settings
    LLM_PROVIDER: str = "gemini"  # "gemini", "grok", "openai", or "mock"
    LLM_TIMEOUT_SECONDS: float = 30.0
    LLM_MAX_RETRIES: int = 2
    LLM_MAX_CONCURRENT_REQUESTS: int = 8
    GROK_API_KEY: str = ""
    GROK_MODEL: str = "grok-2-latest"
    GROK_BASE_URL: str = "https://api.x.ai/v1"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_FALLBACK_MODELS: List[str] = ["gemini-flash-lite-latest", "gemini-3-flash-preview"]

    # Embeddings
    EMBEDDING_PROVIDER: str = "local"  # "local", "openai", "gemini"
    LOCAL_EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"

    # RAG Tuning
    CHUNK_SIZE: int = 500
    CHUNK_OVERLAP: int = 100
    TOP_K: int = 4
    SIMILARITY_THRESHOLD: float = 0.25

    # Persistent Chat Session Management & Inquiry Claim TTL
    CHAT_SESSION_TTL_MINUTES: int = 120
    CHAT_MAX_HISTORY_MESSAGES: int = 20
    INQUIRY_CLAIM_TOKEN_TTL_HOURS: int = 24

    # Directory & Database Paths (Relative to backend directory)
    DOCUMENTS_DIR: str = "knowledge_base/documents"
    PROCESSED_DIR: str = "knowledge_base/processed"
    VECTOR_STORE_DIR: str = "vector_store"
    DATA_DIR: str = "data"
    DB_FILENAME: str = "grandora.db"

    # Optional Server-Side SMTP Notifications
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_ADMIN_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parent.parent.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        origins: List[str] = []
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        origins = [str(item).strip() for item in parsed if str(item).strip()]
                except Exception:
                    origins = []
            elif raw:
                origins = [item.strip() for item in raw.split(",") if item.strip()]
        elif isinstance(v, list):
            origins = [str(item).strip() for item in v if str(item).strip()]

        # Never combine wildcard '*' with allow_credentials=True
        filtered = [o for o in origins if o != "*"]
        return filtered if filtered else list(DEFAULT_CORS_ORIGINS)

    @field_validator("GEMINI_FALLBACK_MODELS", mode="before")
    @classmethod
    def assemble_gemini_fallbacks(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, list):
            return [str(item).strip() for item in v if str(item).strip()]
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        return [str(item).strip() for item in parsed if str(item).strip()]
                except Exception:
                    return []
            return [item.strip() for item in raw.split(",") if item.strip()]
        return ["gemini-flash-lite-latest", "gemini-3-flash-preview"]

    @field_validator("TRUSTED_PROXIES", mode="before")
    @classmethod
    def assemble_trusted_proxies(cls, v: Union[str, List[str]]) -> List[str]:
        entries: List[str] = []
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        entries = [str(item).strip() for item in parsed if str(item).strip()]
                except Exception:
                    entries = []
            elif raw:
                entries = [item.strip() for item in raw.split(",") if item.strip()]
        elif isinstance(v, list):
            entries = [str(item).strip() for item in v if str(item).strip()]

        valid: List[str] = []
        for entry in entries:
            if entry in ("*", "0.0.0.0/0", "::/0"):
                continue
            try:
                ipaddress.ip_network(entry, strict=False)
                valid.append(entry)
            except ValueError:
                continue
        return valid

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "production"

    def validate_production_security(self) -> None:
        """
        Enforces strict security invariants when ENVIRONMENT=production.
        Raises ValueError immediately if insecure defaults or misconfigurations are present.
        """
        if not self.is_production:
            return

        errors: List[str] = []
        if self.DEBUG:
            errors.append("DEBUG must be False when ENVIRONMENT=production.")

        if not self.SECRET_KEY or self.SECRET_KEY == DEFAULT_INSECURE_SECRET_KEY or len(self.SECRET_KEY.strip()) < 32:
            errors.append("SECRET_KEY must be replaced with a cryptographically random 32+ character secret in production.")

        if self.REQUIRE_API_KEY and (
            not self.API_KEY
            or self.API_KEY == DEFAULT_INSECURE_API_KEY
            or "replace-with" in self.API_KEY
            or len(self.API_KEY.strip()) < 24
        ):
            errors.append("API_KEY must be configured with a strong non-default value when REQUIRE_API_KEY=true in production.")

        supabase_url = self.SUPABASE_URL.strip().rstrip("/")
        jwks_url = self.SUPABASE_JWKS_URL.strip() or (f"{supabase_url}/auth/v1/.well-known/jwks.json" if supabase_url else "")
        if not supabase_url or "your-project-id" in supabase_url:
            errors.append("SUPABASE_URL must be configured cleanly in production.")
        if not jwks_url.startswith("https://"):
            errors.append("SUPABASE_JWKS_URL (or SUPABASE_URL) must use HTTPS in production.")

        configured_alg = self.SUPABASE_JWT_ALGORITHM.strip().upper()
        if configured_alg == "HS256" and (
            not self.SUPABASE_JWT_SECRET.strip()
            or "your-supabase-jwt-secret" in self.SUPABASE_JWT_SECRET
        ):
            errors.append("HS256 requires an explicit non-default SUPABASE_JWT_SECRET in production.")

        if not self.CORS_ORIGINS or any(o == "*" for o in self.CORS_ORIGINS):
            errors.append("CORS_ORIGINS must specify explicit trusted origins (never '*') in production.")

        if errors:
            raise ValueError("Production security configuration errors: " + " | ".join(errors))

    @property
    def BASE_DIR(self) -> Path:
        """Root backend directory path."""
        return Path(__file__).resolve().parent.parent.parent

    @property
    def RESOLVED_DOCUMENTS_DIR(self) -> Path:
        path = Path(self.DOCUMENTS_DIR)
        if not path.is_absolute():
            path = self.BASE_DIR / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def RESOLVED_PROCESSED_DIR(self) -> Path:
        path = Path(self.PROCESSED_DIR)
        if not path.is_absolute():
            path = self.BASE_DIR / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def RESOLVED_VECTOR_STORE_DIR(self) -> Path:
        path = Path(self.VECTOR_STORE_DIR)
        if not path.is_absolute():
            path = self.BASE_DIR / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def RESOLVED_DATA_DIR(self) -> Path:
        path = Path(self.DATA_DIR)
        if not path.is_absolute():
            path = self.BASE_DIR / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def RESOLVED_DB_PATH(self) -> Path:
        return self.RESOLVED_DATA_DIR / self.DB_FILENAME


@lru_cache()
def get_settings() -> Settings:
    """Cached settings singleton."""
    return Settings()
