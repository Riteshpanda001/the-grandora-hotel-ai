"""
Structured logging configuration for The Grandora Hotel backend.
Includes automatic redaction of Bearer tokens, API keys, and passwords.
"""

import logging
import re
import sys
from typing import Optional


class SensitiveDataFilter(logging.Filter):
    """Redacts Bearer tokens, JWTs, API keys, and password strings from log output."""

    _PATTERNS = [
        (re.compile(r"(Bearer\s+)[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+", re.I), r"\1[REDACTED_JWT]"),
        (re.compile(r"(Bearer\s+)[A-Za-z0-9\-_\.=]+", re.I), r"\1[REDACTED_TOKEN]"),
        (re.compile(r"\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\b"), "[REDACTED_JWT]"),
        (re.compile(r"\b(sb_secret_[A-Za-z0-9\-_]{8,}|AQ\.[A-Za-z0-9\-_]{16,}|AIza[0-9A-Za-z\-_]{20,}|xai-[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z\-_]{16,})\b"), "[REDACTED_API_KEY]"),
        (re.compile(r"([\"']?(?:password|secret|token|api_key|apikey|smtp_password)[\"']?\s*[:=]\s*[\"']?)([^\"'\s,}]+)", re.I), r"\1[REDACTED]"),
    ]

    @classmethod
    def sanitize(cls, text: str) -> str:
        if not text:
            return text
        masked = text
        for pattern, repl in cls._PATTERNS:
            masked = pattern.sub(repl, masked)
        return masked

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            formatted = record.getMessage()
            sanitized = self.sanitize(formatted)
            if sanitized != formatted:
                record.msg = sanitized
                record.args = ()
        except Exception:
            pass
        return True


def setup_logging(log_level: Optional[str] = "INFO") -> logging.Logger:
    """Configures structured console logging with custom format and secret redaction."""
    level = getattr(logging, (log_level or "INFO").upper(), logging.INFO)

    log_format = "%(asctime)s | %(levelname)-8s | %(name)s:%(funcName)s:%(lineno)d - %(message)s"
    date_format = "%Y-%m-%d %H:%M:%S"

    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(SensitiveDataFilter())

    logging.basicConfig(
        level=level,
        format=log_format,
        datefmt=date_format,
        handlers=[handler],
        force=True,
    )

    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

    logger = logging.getLogger("grandora")
    logger.setLevel(level)
    return logger


logger = setup_logging()
