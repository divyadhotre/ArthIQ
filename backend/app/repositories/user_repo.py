"""Repository for user identities, profiles, preferences, sessions, and recovery tokens."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.models.identity import (
    EmailVerificationToken,
    PasswordResetToken,
    RefreshToken,
    User,
    UserPreference,
    UserProfile,
)


class UserRepository:
    """Handles user, profile, session, and credential recovery persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = (
            select(User)
            .options(selectinload(User.profile), selectinload(User.preferences))
            .where(User.id == user_id)
        )
        return self._db.scalar(stmt)

    def get_by_email(self, normalized_email: str) -> User | None:
        canonical_email = normalized_email.strip().lower()
        stmt = (
            select(User)
            .options(selectinload(User.profile), selectinload(User.preferences))
            .where(User.email == canonical_email)
        )
        return self._db.scalar(stmt)

    def create_user_bundle(
        self,
        *,
        email: str,
        password_hash: str,
        full_name: str,
        default_currency: str,
        timezone: str,
        persona_type: str = "individual",
    ) -> User:
        canonical_email = email.strip().lower()
        user = User(email=canonical_email, password_hash=password_hash, is_active=True)
        self._db.add(user)
        self._db.flush()

        profile = UserProfile(
            user_id=user.id,
            full_name=full_name,
            persona_type=persona_type,
            default_currency=default_currency,
            timezone=timezone,
            cycle_start_day=1,
            onboarding_completed=False,
        )
        preferences = UserPreference(user_id=user.id)
        self._db.add_all([profile, preferences])
        self._db.flush()
        user.profile = profile
        user.preferences = preferences
        return user

    def create_refresh_token(
        self,
        *,
        user_id: uuid.UUID,
        family_id: uuid.UUID,
        token_hash: str,
        expires_at: datetime,
        device_label: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> RefreshToken:
        record = RefreshToken(
            user_id=user_id,
            family_id=family_id,
            token_hash=token_hash,
            expires_at=expires_at,
            device_label=device_label,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self._db.add(record)
        self._db.flush()
        return record

    def get_refresh_token_by_hash(self, token_hash: str) -> RefreshToken | None:
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        return self._db.scalar(stmt)

    def revoke_token_family(self, family_id: uuid.UUID, revoked_at: datetime) -> None:
        stmt = (
            update(RefreshToken)
            .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=revoked_at)
        )
        self._db.execute(stmt)

    def revoke_all_user_tokens(
        self, user_id: uuid.UUID, revoked_at: datetime | None = None
    ) -> None:
        ts = revoked_at or datetime.now(UTC)
        stmt = (
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=ts)
        )
        self._db.execute(stmt)

    def create_password_reset_token(
        self, *, user_id: uuid.UUID, token_hash: str, expires_at: datetime
    ) -> PasswordResetToken:
        token = PasswordResetToken(user_id=user_id, token_hash=token_hash, expires_at=expires_at)
        self._db.add(token)
        self._db.flush()
        return token

    def get_password_reset_by_hash(self, token_hash: str) -> PasswordResetToken | None:
        stmt = select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        return self._db.scalar(stmt)

    def create_email_verification_token(
        self, *, user_id: uuid.UUID, token_hash: str, expires_at: datetime
    ) -> EmailVerificationToken:
        token = EmailVerificationToken(
            user_id=user_id, token_hash=token_hash, expires_at=expires_at
        )
        self._db.add(token)
        self._db.flush()
        return token

    def get_email_verification_by_hash(self, token_hash: str) -> EmailVerificationToken | None:
        stmt = select(EmailVerificationToken).where(EmailVerificationToken.token_hash == token_hash)
        return self._db.scalar(stmt)
