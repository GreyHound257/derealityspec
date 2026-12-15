import time
from collections import defaultdict, deque
from threading import Lock
from typing import Callable, Optional
from fastapi import HTTPException, Request, status
from core.config import TRUST_PROXY_HEADERS


def get_client_ip(request: Request) -> str:
    """Resolve client IP safely without blindly trusting spoofable leftmost X-Forwarded-For values."""
    if TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            # Behind a single trusted reverse proxy (e.g., Railway/Vercel), the rightmost non-empty hop
            # is appended by the trusted proxy itself rather than forged by the caller.
            parts = [p.strip() for p in forwarded.split(",") if p.strip()]
            if parts:
                return parts[-1]
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            return real_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0]))) if q else window_seconds
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowLimiter()


def rate_limit_dependency(
    scope: str,
    max_requests: int,
    window_seconds: int,
    key_fn: Optional[Callable[[Request], str]] = None,
):
    """FastAPI dependency enforcing a rate limit bucket per client IP (and optional extra key)."""

    async def _dependency(request: Request):
        ip = get_client_ip(request)
        extra = key_fn(request) if key_fn else ""
        bucket_key = f"{scope}:{ip}:{extra}" if extra else f"{scope}:{ip}"
        rate_limiter.check(bucket_key, max_requests=max_requests, window_seconds=window_seconds)

    return _dependency


limit_login = rate_limit_dependency("auth:login", max_requests=10, window_seconds=300)
limit_password_reset = rate_limit_dependency("auth:reset", max_requests=6, window_seconds=900)
limit_public_registration = rate_limit_dependency("public:register", max_requests=10, window_seconds=600)
limit_public_submission = rate_limit_dependency("public:submit", max_requests=12, window_seconds=600)
limit_upload = rate_limit_dependency("uploads:general", max_requests=25, window_seconds=600)
