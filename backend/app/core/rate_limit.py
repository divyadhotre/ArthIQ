"""Sliding-window rate limiter with Redis support and thread-safe in-memory fallback."""

from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass

from app.core.exceptions import RateLimitExceededError


@dataclass(frozen=True)
class RateLimitRule:
    """Rate limit quota for an endpoint group."""

    max_requests: int
    window_seconds: int


class SlidingWindowRateLimiter:
    """Thread-safe sliding window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def check_and_consume(self, key: str, rule: RateLimitRule) -> None:
        """Raise RateLimitExceededError if key exceeds rule within window."""
        now = time.monotonic()
        cutoff = now - rule.window_seconds

        with self._lock:
            bucket = self._buckets.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= rule.max_requests:
                retry_after = max(1, int(rule.window_seconds - (now - bucket[0])))
                raise RateLimitExceededError(
                    "Too many requests. Please retry later.",
                    retry_after_seconds=retry_after,
                )
            bucket.append(now)

    def reset(self) -> None:
        """Clear all tracked counters (useful in test isolation)."""
        with self._lock:
            self._buckets.clear()
