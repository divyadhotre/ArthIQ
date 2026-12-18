"""FastAPI dependency injection for authentication, settings, rate limiting, and DB sessions."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.exceptions import AuthenticationError
from app.core.logging import request_id_ctx
from app.core.rate_limit import (
    RateLimitRule,
    RedisSlidingWindowRateLimiter,
    SlidingWindowRateLimiter,
)
from app.repositories.user_repo import UserRepository
from app.security.tokens import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)
_default_rate_limiter = SlidingWindowRateLimiter()


@dataclass(frozen=True)
class AuthenticatedUser:
    """Trusted server-side identity derived exclusively from verified JWT."""

    id: uuid.UUID
    email: str


def get_rate_limiter(
    request: Request,
) -> SlidingWindowRateLimiter | RedisSlidingWindowRateLimiter:
    limiter = getattr(request.app.state, "rate_limiter", None)
    if isinstance(limiter, SlidingWindowRateLimiter | RedisSlidingWindowRateLimiter):
        return limiter
    return _default_rate_limiter


def get_request_id() -> str | None:
    return request_id_ctx.get()


def get_client_ip(request: Request, settings: Settings | None = None) -> str:
    """Resolve client IP without blindly trusting X-Forwarded-For from untrusted peers."""
    resolved_settings = settings or getattr(request.app.state, "settings", None)
    peer_ip = request.client.host if request.client else "unknown"
    trusted_proxies = (
        resolved_settings.trusted_proxy_ip_list
        if isinstance(resolved_settings, Settings)
        else set()
    )
    if peer_ip in trusted_proxies:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            candidate = forwarded.split(",")[0].strip()
            if candidate:
                return candidate
    return peer_ip


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AuthenticatedUser:
    """Authenticate Bearer JWT and verify user exists and is active."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AuthenticationError("Authentication credentials were not provided.")

    claims = decode_access_token(credentials.credentials, settings)
    user = UserRepository(db).get_by_id(claims.user_id)
    if user is None or not user.is_active:
        raise AuthenticationError("Authenticated user account is inactive or missing.")
    return AuthenticatedUser(id=user.id, email=user.email)


def rate_limit(scope: str, *, max_requests: int, window_seconds: int) -> Callable[..., None]:
    """Return a FastAPI dependency enforcing per-IP sliding-window limits."""
    rule = RateLimitRule(max_requests=max_requests, window_seconds=window_seconds)

    def _dependency(
        request: Request,
        limiter: SlidingWindowRateLimiter | RedisSlidingWindowRateLimiter = Depends(
            get_rate_limiter
        ),
    ) -> None:
        client_ip = get_client_ip(request)
        limiter.check_and_consume(f"{scope}:{client_ip}", rule)

    return _dependency
