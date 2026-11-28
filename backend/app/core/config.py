"""
Application configuration using pydantic-settings.
Dynamically resolves paths and loads variables from .env file.
"""

from functools import lru_cache
from pathlib import Path
from typing import List, Union
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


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

    # Security & RBAC
    SECRET_KEY: str = "grandora-super-secret-key-2026"
    API_KEY: str = "grandora-concierge-secret-api-key"
    REQUIRE_API_KEY: bool = False
    CORS_ORIGINS: List[str] = ["*"]
    SUPABASE_URL: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_AUDIENCE: str = "authenticated"
    SUPABASE_JWT_ALGORITHMS: List[str] = ["HS256", "RS256", "ES256"]

    # LLM Settings
    LLM_PROVIDER: str = "gemini"  # "grok", "gemini", "openai", or "mock"
    GROK_API_KEY: str = ""
    GROK_MODEL: str = "grok-2-latest"
    GROK_BASE_URL: str = "https://api.x.ai/v1"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-1.5-flash"

    # Embeddings
    EMBEDDING_PROVIDER: str = "local"  # "local", "openai", "gemini"
    LOCAL_EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"

    # RAG Tuning
    CHUNK_SIZE: int = 500
    CHUNK_OVERLAP: int = 100
    TOP_K: int = 4
    SIMILARITY_THRESHOLD: float = 0.25

    # Directory Paths (Relative to backend directory)
    DOCUMENTS_DIR: str = "knowledge_base/documents"
    PROCESSED_DIR: str = "knowledge_base/processed"
    VECTOR_STORE_DIR: str = "vector_store"

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parent.parent.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",")]
        elif isinstance(v, list):
            return v
        return ["*"]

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


@lru_cache()
def get_settings() -> Settings:
    """Cached settings singleton."""
    return Settings()
