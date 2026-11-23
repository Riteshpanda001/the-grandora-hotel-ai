"""
Structured logging configuration for The Grandora Hotel backend.
"""

import logging
import sys
from typing import Optional


def setup_logging(log_level: Optional[str] = "INFO") -> logging.Logger:
    """Configures structured console logging with custom format."""
    level = getattr(logging, (log_level or "INFO").upper(), logging.INFO)

    log_format = "%(asctime)s | %(levelname)-8s | %(name)s:%(funcName)s:%(lineno)d - %(message)s"
    date_format = "%Y-%m-%d %H:%M:%S"

    # Root logger configuration
    logging.basicConfig(
        level=level,
        format=log_format,
        datefmt=date_format,
        handlers=[logging.StreamHandler(sys.stdout)],
        force=True
    )

    # Silence overly verbose external loggers
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

    logger = logging.getLogger("grandora")
    logger.setLevel(level)
    return logger


logger = setup_logging()
