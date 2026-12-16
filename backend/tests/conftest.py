"""
Pytest configuration ensuring tests execute against an isolated temporary SQLite database
and an ephemeral per-session JWT secret rather than live runtime .env secrets or grandora.db.
"""

import os
import secrets
import tempfile
from pathlib import Path

# Generate an ephemeral random HMAC key for unit tests so auth.py never falls back to SECRET_KEY
_TEST_JWT_SECRET = secrets.token_urlsafe(32)

os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_JWKS_URL"] = ""
os.environ["SUPABASE_JWT_ISSUER"] = ""
os.environ["SUPABASE_JWT_ALGORITHM"] = ""
os.environ["SUPABASE_JWT_ALGORITHMS"] = '["HS256", "RS256", "ES256"]'
os.environ["SUPABASE_SECRET_KEY"] = ""
os.environ["SUPABASE_JWT_SECRET"] = _TEST_JWT_SECRET
os.environ["REQUIRE_API_KEY"] = "false"
os.environ["LLM_PROVIDER"] = "fallback"

from app.core.config import get_settings
get_settings.cache_clear()

from app.db.database import reset_database_manager
from app.core.rate_limit import get_rate_limiter


_TEST_DB_TMPDIR = tempfile.TemporaryDirectory(prefix="grandora_pytest_db_")


def pytest_sessionstart(session):
    test_db_path = Path(_TEST_DB_TMPDIR.name) / "test_grandora.db"
    reset_database_manager(db_path=test_db_path)
    get_rate_limiter().reset()


def pytest_sessionfinish(session, exitstatus):
    try:
        _TEST_DB_TMPDIR.cleanup()
    except Exception:
        pass
