"""Sliding-window rate limiter with optional Redis backend and thread-safe in-memory fallback."""

from __future__ import annotations

import logging
import threading
import time
import uuid
from collections import deque
from dataclasses import dataclass
from typing import Any

from app.core.exceptions import RateLimitExceededError

logger = logging.getLogger("arthiq.ratelimit")


@dataclass(frozen=True)
class RateLimitRule:
    """Rate limit quota for an endpoint group."""

    max_requests: int
    window_seconds: int


class SlidingWindowRateLimiter:
    """Thread-safe process-local sliding window rate limiter."""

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


class RedisSlidingWindowRateLimiter:
    """Redis sorted-set distributed rate limiter with automatic in-memory fallback."""

    def __init__(
        self,
        redis_url: str,
        *,
        key_prefix: str = "arthiq:rl:",
        socket_timeout: float = 0.5,
    ) -> None:
        import redis  # lazy import; pinned in backend/requirements.txt

        self._client: Any = redis.Redis.from_url(
            redis_url,
            socket_timeout=socket_timeout,
            socket_connect_timeout=socket_timeout,
            decode_responses=True,
        )
        self._key_prefix = key_prefix
        self._fallback = SlidingWindowRateLimiter()

    def check_and_consume(self, key: str, rule: RateLimitRule) -> None:
        """Enforce sliding-window quota in Redis ZSET, falling back cleanly on Redis outage."""
        namespaced = f"{self._key_prefix}{key}"
        now_ms = int(time.time() * 1000)
        window_ms = rule.window_seconds * 1000
        cutoff_ms = now_ms - window_ms
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"

        try:
            pipe = self._client.pipeline(transaction=True)
            pipe.zremrangebyscore(namespaced, 0, cutoff_ms)
            pipe.zcard(namespaced)
            _, current_count = pipe.execute()

            if int(current_count) >= rule.max_requests:
                raise RateLimitExceededError(
                    "Too many requests. Please retry later.",
                    retry_after_seconds=max(1, rule.window_seconds),
                )

            write_pipe = self._client.pipeline(transaction=True)
            write_pipe.zadd(namespaced, {member: float(now_ms)})
            write_pipe.expire(namespaced, rule.window_seconds + 5)
            write_pipe.execute()
            return
        except RateLimitExceededError:
            raise
        except Exception as exc:
            logger.warning(
                "Redis rate limiter unavailable (%s); falling back to local memory.", exc
            )
            self._fallback.check_and_consume(key, rule)

    def reset(self) -> None:
        self._fallback.reset()
