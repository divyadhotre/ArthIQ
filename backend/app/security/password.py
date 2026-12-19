"""Argon2id password hashing and policy validation."""

from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.exceptions import DomainValidationError

COMMON_WEAK_PASSWORDS = frozenset(
    {
        "password1234",
        "123456789012",
        "qwertyuiop12",
        "arthiq123456",
        "letmein12345",
    }
)

_password_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=1)


def validate_password_strength(password: str, *, min_length: int = 12) -> None:
    """Enforce password length and complexity policy without exposing raw password."""
    if len(password) < min_length:
        raise DomainValidationError(
            f"Password must be at least {min_length} characters long.",
            error_code="WEAK_PASSWORD",
        )
    if password.lower() in COMMON_WEAK_PASSWORDS:
        raise DomainValidationError(
            "Password is too common; choose a stronger passphrase.",
            error_code="WEAK_PASSWORD",
        )
    has_letter = any(ch.isalpha() for ch in password)
    has_digit_or_symbol = any(ch.isdigit() or not ch.isalnum() for ch in password)
    if not (has_letter and has_digit_or_symbol):
        raise DomainValidationError(
            "Password must include letters and at least one number or symbol.",
            error_code="WEAK_PASSWORD",
        )


def hash_password(password: str) -> str:
    """Hash plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password_hash: str, candidate_password: str) -> bool:
    """Verify password against stored Argon2id hash in constant-safe manner."""
    try:
        return _password_hasher.verify(password_hash, candidate_password)
    except (VerificationError, InvalidHashError):
        return False
