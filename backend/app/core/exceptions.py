"""Domain and application exception hierarchy mapped cleanly to HTTP error envelopes."""

from __future__ import annotations

from typing import Any


class ArthIQError(Exception):
    """Base application exception."""

    status_code: int = 400
    error_code: str = "ARTHIQ_ERROR"

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        error_code: str | None = None,
        details: list[dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.details = details or []


class AuthenticationError(ArthIQError):
    status_code = 401
    error_code = "AUTHENTICATION_FAILED"


class AuthorizationError(ArthIQError):
    status_code = 403
    error_code = "FORBIDDEN"


class NotFoundError(ArthIQError):
    status_code = 404
    error_code = "NOT_FOUND"


class ConflictError(ArthIQError):
    status_code = 409
    error_code = "CONFLICT"


class DomainValidationError(ArthIQError):
    status_code = 422
    error_code = "DOMAIN_VALIDATION_ERROR"


class RateLimitExceededError(ArthIQError):
    status_code = 429
    error_code = "RATE_LIMIT_EXCEEDED"

    def __init__(self, message: str = "Too many requests", retry_after_seconds: int = 60) -> None:
        super().__init__(message)
        self.retry_after_seconds = retry_after_seconds
