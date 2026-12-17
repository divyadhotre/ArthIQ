"""JWT access tokens and opaque rotating refresh/recovery token helpers."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import Settings
from app.core.exceptions import AuthenticationError


@dataclass(frozen=True)
class AccessTokenClaims:
    """Verified server-side claims extracted from an access JWT."""

    user_id: uuid.UUID
    jti: str
    expires_at: datetime


def create_access_token(user_id: uuid.UUID, settings: Settings) -> tuple[str, int]:
    """Mint a short-lived signed JWT access token. Returns (token, expires_in_seconds)."""
    now = datetime.now(UTC)
    expires_delta = timedelta(minutes=settings.access_token_expire_minutes)
    exp = now + expires_delta
    payload = {
        "sub": str(user_id),
        "jti": str(uuid.uuid4()),
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, int(expires_delta.total_seconds())


def decode_access_token(token: str, settings: Settings) -> AccessTokenClaims:
    """Verify JWT signature, expiry, and token type."""
    try:
        decoded = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "jti", "type", "exp", "iat"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired.", error_code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise AuthenticationError("Invalid access token.", error_code="INVALID_TOKEN") from exc

    if decoded.get("type") != "access":
        raise AuthenticationError("Invalid token type.", error_code="INVALID_TOKEN")

    try:
        user_id = uuid.UUID(str(decoded["sub"]))
    except ValueError as exc:
        raise AuthenticationError("Malformed token subject.", error_code="INVALID_TOKEN") from exc

    exp_ts = int(decoded["exp"])
    return AccessTokenClaims(
        user_id=user_id,
        jti=str(decoded["jti"]),
        expires_at=datetime.fromtimestamp(exp_ts, tz=UTC),
    )


def generate_opaque_token() -> str:
    """Generate a high-entropy CSPRNG opaque token for refresh/reset/verification flows."""
    return secrets.token_urlsafe(48)


def hash_opaque_token(raw_token: str, secret_key: str) -> str:
    """Compute keyed HMAC-SHA256 digest so raw opaque tokens are never stored in DB."""
    return hmac.new(
        secret_key.encode("utf-8"),
        raw_token.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
