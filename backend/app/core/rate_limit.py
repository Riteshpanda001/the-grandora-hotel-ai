"""
Thread-safe sliding-window rate limiter for public and AI endpoints.
Protects against abuse, denial-of-service, and unbounded LLM API spend.
"""

import ipaddress
import time
import threading
from collections import deque
from typing import Deque, Dict, List, Tuple, Callable
from fastapi import HTTPException, Request, Response, status
from app.core.config import get_settings
from app.core.logging_config import logger


class SlidingWindowRateLimiter:
    """In-memory per-(ip, bucket) sliding-window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[Tuple[str, str], Deque[float]] = {}

    def reset(self) -> None:
        """Clears all rate-limit counters (primarily for isolated unit tests)."""
        with self._lock:
            self._buckets.clear()

    def check(self, client_key: str, bucket: str, max_requests: int, window_seconds: int = 60) -> Tuple[bool, int, int]:
        """
        Records and evaluates a request against the sliding window.
        Returns (allowed, remaining, retry_after_seconds).
        """
        now = time.monotonic()
        cutoff = now - window_seconds
        key = (client_key, bucket)

        with self._lock:
            q = self._buckets.get(key)
            if q is None:
                q = deque()
                self._buckets[key] = q

            while q and q[0] <= cutoff:
                q.popleft()

            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0])) + 1)
                return False, 0, retry_after

            q.append(now)
            remaining = max(0, max_requests - len(q))

            # Periodic opportunistic cleanup of empty/stale buckets to prevent unbounded growth
            if len(self._buckets) > 5000:
                stale = [k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff]
                for k in stale:
                    self._buckets.pop(k, None)

            return True, remaining, 0


_rate_limiter = SlidingWindowRateLimiter()


def get_rate_limiter() -> SlidingWindowRateLimiter:
    return _rate_limiter


def _is_trusted_proxy(ip_str: str, trusted_entries: List[str]) -> bool:
    """Return True if ip_str matches any configured trusted proxy IP or CIDR (excluding /0 wildcards)."""
    try:
        ip_obj = ipaddress.ip_address(ip_str.strip())
    except ValueError:
        return False

    for entry in trusted_entries:
        candidate = (entry or "").strip()
        if not candidate:
            continue
        try:
            net = ipaddress.ip_network(candidate, strict=False)
        except ValueError:
            continue
        if net.prefixlen == 0:
            continue
        if ip_obj in net:
            return True
    return False


def _extract_client_ip(request: Request) -> str:
    """Resolve client IP from X-Forwarded-For ONLY when peer address is an explicitly trusted proxy."""
    peer_host = request.client.host.strip() if (request.client and request.client.host) else "unknown"
    settings = get_settings()
    trusted = settings.TRUSTED_PROXIES

    if peer_host != "unknown" and _is_trusted_proxy(peer_host, trusted):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            hops = [h.strip() for h in forwarded.split(",") if h.strip()]
            # Walk right-to-left skipping trusted proxy hops so client-spoofed prefixes cannot spoof identity
            for hop in reversed(hops):
                try:
                    ipaddress.ip_address(hop)
                except ValueError:
                    continue
                if not _is_trusted_proxy(hop, trusted):
                    return hop
            for hop in hops:
                try:
                    ipaddress.ip_address(hop)
                    return hop
                except ValueError:
                    continue
    return peer_host


def _extract_rate_limit_identity(request: Request) -> Tuple[str, str]:
    """
    Resolve rate-limit bucket identity.
    Uses verified Supabase user ID when a valid Bearer JWT is supplied; otherwise uses trusted client IP.
    """
    client_ip = _extract_client_ip(request)
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token:
            try:
                from app.core.auth import verify_supabase_token

                user = verify_supabase_token(token)
                return f"user:{user.id}", f"user:{user.id[:8]}"
            except Exception:
                pass
    return f"ip:{client_ip}", f"ip:{client_ip}"


def make_rate_limit_dependency(bucket: str, limit_getter: Callable[[], int], window_seconds: int = 60):
    """Creates a FastAPI Depends() callable enforcing per-(user|ip) sliding window limits."""

    async def _rate_limit_dep(request: Request, response: Response) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        max_requests = max(1, int(limit_getter()))
        client_key, log_identity = _extract_rate_limit_identity(request)
        allowed, remaining, retry_after = _rate_limiter.check(
            client_key=client_key,
            bucket=bucket,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

        headers_map = {
            "X-RateLimit-Limit": str(max_requests),
            "X-RateLimit-Remaining": str(remaining),
        }
        response.headers.update(headers_map)
        request.state.rate_limit_headers = headers_map

        if not allowed:
            logger.warning(f"Rate limit exceeded for '{log_identity}' on bucket '{bucket}' ({max_requests}/min)")
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment before trying again.",
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(max_requests),
                    "X-RateLimit-Remaining": "0",
                },
            )

    return _rate_limit_dep


rate_limit_chat = make_rate_limit_dependency(
    "chat", lambda: get_settings().RATE_LIMIT_CHAT_PER_MIN
)
rate_limit_inquiry = make_rate_limit_dependency(
    "inquiry", lambda: get_settings().RATE_LIMIT_INQUIRY_PER_MIN
)
rate_limit_feedback = make_rate_limit_dependency(
    "feedback", lambda: get_settings().RATE_LIMIT_FEEDBACK_PER_MIN
)
