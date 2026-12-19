"""Authentication, Argon2id verification, rotating refresh tokens, and recovery services."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ConflictError, DomainValidationError
from app.core.seed import seed_system_reference_data
from app.core.tasks import NotificationDispatcher
from app.models.identity import User
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserSummary,
    VerifyEmailRequest,
)
from app.security.password import hash_password, validate_password_strength, verify_password
from app.security.tokens import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def to_user_summary(user: User) -> UserSummary:
    profile = user.profile
    return UserSummary(
        id=user.id,
        email=user.email,
        is_active=user.is_active,
        email_verified_at=user.email_verified_at,
        full_name=profile.full_name if profile else "",
        persona_type=profile.persona_type if profile else "individual",
        default_currency=profile.default_currency if profile else "INR",
        timezone=profile.timezone if profile else "Asia/Kolkata",
        cycle_start_day=profile.cycle_start_day if profile else 1,
        onboarding_completed=profile.onboarding_completed if profile else False,
    )


class AuthService:
    """Handles registration, login, token rotation, logout, and password recovery."""

    def __init__(
        self,
        db: Session,
        settings: Settings,
        dispatcher: NotificationDispatcher | None = None,
    ) -> None:
        self._db = db
        self._settings = settings
        self._users = UserRepository(db)
        self._audit = AuditRepository(db)
        self._dispatcher = dispatcher or NotificationDispatcher()

    def register(
        self,
        payload: RegisterRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> AuthTokenResponse:
        validate_password_strength(payload.password, min_length=self._settings.password_min_length)
        existing = self._users.get_by_email(payload.email)
        if existing is not None:
            self._audit.record(
                user_id=None,
                action="auth.register.conflict",
                resource_type="user",
                outcome="rejected",
                request_id=request_id,
                ip_address=ip_address,
            )
            self._db.commit()
            raise ConflictError(
                "An account with this email already exists.", error_code="EMAIL_EXISTS"
            )

        seed_system_reference_data(self._db)
        try:
            user = self._users.create_user_bundle(
                email=payload.email,
                password_hash=hash_password(payload.password),
                full_name=payload.full_name.strip(),
                default_currency=self._settings.default_currency,
                timezone=payload.timezone.strip() or self._settings.default_timezone,
                persona_type=payload.persona_type.strip() or "individual",
            )
        except IntegrityError as exc:
            self._db.rollback()
            raise ConflictError(
                "An account with this email already exists.", error_code="EMAIL_EXISTS"
            ) from exc

        raw_verify = generate_opaque_token()
        self._users.create_email_verification_token(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_verify, self._settings.jwt_secret_key),
            expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
        self._dispatcher.dispatch_email_verification(user.email, raw_verify)

        response = self._issue_session_tokens(
            user=user,
            family_id=uuid.uuid4(),
            device_label=None,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self._audit.record(
            user_id=user.id,
            action="auth.registered",
            resource_type="user",
            resource_id=str(user.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()
        return response

    def login(
        self,
        payload: LoginRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> AuthTokenResponse:
        user = self._users.get_by_email(payload.email)
        if user is None or not verify_password(user.password_hash, payload.password):
            self._audit.record(
                user_id=user.id if user else None,
                action="auth.login.failed",
                resource_type="session",
                outcome="failure",
                request_id=request_id,
                ip_address=ip_address,
            )
            self._db.commit()
            raise AuthenticationError("Invalid email or password.")

        if not user.is_active:
            raise AuthenticationError("Account is disabled.", error_code="ACCOUNT_DISABLED")

        user.last_login_at = datetime.now(UTC)
        response = self._issue_session_tokens(
            user=user,
            family_id=uuid.uuid4(),
            device_label=payload.device_label,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self._audit.record(
            user_id=user.id,
            action="auth.login.succeeded",
            resource_type="session",
            resource_id=str(user.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()
        return response

    def refresh(
        self,
        payload: RefreshTokenRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> AuthTokenResponse:
        now = datetime.now(UTC)
        token_hash = hash_opaque_token(payload.refresh_token, self._settings.jwt_secret_key)
        existing = self._users.get_refresh_token_by_hash(token_hash)

        if existing is None:
            raise AuthenticationError("Invalid refresh token.", error_code="INVALID_REFRESH_TOKEN")

        if existing.revoked_at is not None:
            # Replay detection: revoke the entire family immediately
            self._users.revoke_token_family(existing.family_id, now)
            self._audit.record(
                user_id=existing.user_id,
                action="auth.refresh_replay_detected",
                resource_type="session",
                resource_id=str(existing.family_id),
                outcome="revoked_family",
                request_id=request_id,
                ip_address=ip_address,
            )
            self._db.commit()
            raise AuthenticationError(
                "Refresh token reuse detected; session family revoked.",
                error_code="REFRESH_TOKEN_REUSED",
            )

        if _as_utc(existing.expires_at) <= now:
            existing.revoked_at = now
            self._db.commit()
            raise AuthenticationError("Refresh token expired.", error_code="REFRESH_TOKEN_EXPIRED")

        user = self._users.get_by_id(existing.user_id)
        if user is None or not user.is_active:
            raise AuthenticationError("User session is no longer active.")

        raw_refresh = generate_opaque_token()
        new_hash = hash_opaque_token(raw_refresh, self._settings.jwt_secret_key)
        new_record = self._users.create_refresh_token(
            user_id=user.id,
            family_id=existing.family_id,
            token_hash=new_hash,
            expires_at=now + timedelta(days=self._settings.refresh_token_expire_days),
            device_label=existing.device_label,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        existing.revoked_at = now
        existing.replaced_by_id = new_record.id

        access_token, expires_in = create_access_token(user.id, self._settings)
        self._audit.record(
            user_id=user.id,
            action="auth.token_refreshed",
            resource_type="session",
            resource_id=str(new_record.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()
        return AuthTokenResponse(
            access_token=access_token,
            refresh_token=raw_refresh,
            expires_in=expires_in,
            user=to_user_summary(user),
        )

    def logout(
        self,
        *,
        user_id: uuid.UUID,
        payload: LogoutRequest,
        request_id: str | None = None,
        ip_address: str | None = None,
    ) -> None:
        now = datetime.now(UTC)
        if payload.revoke_all_sessions:
            self._users.revoke_all_user_tokens(user_id, now)
        elif payload.refresh_token:
            token_hash = hash_opaque_token(payload.refresh_token, self._settings.jwt_secret_key)
            record = self._users.get_refresh_token_by_hash(token_hash)
            if record is not None and record.user_id == user_id and record.revoked_at is None:
                self._users.revoke_token_family(record.family_id, now)

        self._audit.record(
            user_id=user_id,
            action="auth.logout",
            resource_type="session",
            resource_id=str(user_id),
            metadata={"revoke_all": payload.revoke_all_sessions},
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()

    def forgot_password(
        self,
        payload: ForgotPasswordRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
    ) -> str | None:
        """Initiate password reset without leaking account existence.

        Returns the raw reset token only when running in `test` mode for deterministic
        verification via injected/test harnesses; HTTP endpoints never return it.
        """
        user = self._users.get_by_email(payload.email)
        if user is None or not user.is_active:
            return None

        raw_token = generate_opaque_token()
        self._users.create_password_reset_token(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_token, self._settings.jwt_secret_key),
            expires_at=datetime.now(UTC) + timedelta(minutes=30),
        )
        self._dispatcher.dispatch_password_reset(user.email, raw_token)
        self._audit.record(
            user_id=user.id,
            action="auth.password_reset_requested",
            resource_type="user",
            resource_id=str(user.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()
        return raw_token if self._settings.app_env == "test" else None

    def reset_password(
        self,
        payload: ResetPasswordRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
    ) -> None:
        now = datetime.now(UTC)
        validate_password_strength(
            payload.new_password, min_length=self._settings.password_min_length
        )
        token_hash = hash_opaque_token(payload.token, self._settings.jwt_secret_key)
        record = self._users.get_password_reset_by_hash(token_hash)
        if record is None or record.used_at is not None or _as_utc(record.expires_at) <= now:
            raise DomainValidationError(
                "Password reset token is invalid or expired.",
                error_code="INVALID_RESET_TOKEN",
            )

        user = self._users.get_by_id(record.user_id)
        if user is None or not user.is_active:
            raise DomainValidationError("Account unavailable.", error_code="INVALID_RESET_TOKEN")

        user.password_hash = hash_password(payload.new_password)
        record.used_at = now
        self._users.revoke_all_user_tokens(user.id, now)
        self._audit.record(
            user_id=user.id,
            action="auth.password_reset_completed",
            resource_type="user",
            resource_id=str(user.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()

    def verify_email(
        self,
        payload: VerifyEmailRequest,
        *,
        request_id: str | None = None,
        ip_address: str | None = None,
    ) -> None:
        now = datetime.now(UTC)
        token_hash = hash_opaque_token(payload.token, self._settings.jwt_secret_key)
        record = self._users.get_email_verification_by_hash(token_hash)
        if record is None or record.verified_at is not None or _as_utc(record.expires_at) <= now:
            raise DomainValidationError(
                "Email verification token is invalid or expired.",
                error_code="INVALID_VERIFICATION_TOKEN",
            )
        user = self._users.get_by_id(record.user_id)
        if user is None or not user.is_active:
            raise DomainValidationError(
                "Account unavailable.", error_code="INVALID_VERIFICATION_TOKEN"
            )
        record.verified_at = now
        user.email_verified_at = now
        self._audit.record(
            user_id=user.id,
            action="auth.email_verified",
            resource_type="user",
            resource_id=str(user.id),
            request_id=request_id,
            ip_address=ip_address,
        )
        self._db.commit()

    def _issue_session_tokens(
        self,
        *,
        user: User,
        family_id: uuid.UUID,
        device_label: str | None,
        ip_address: str | None,
        user_agent: str | None,
    ) -> AuthTokenResponse:
        now = datetime.now(UTC)
        access_token, expires_in = create_access_token(user.id, self._settings)
        raw_refresh = generate_opaque_token()
        self._users.create_refresh_token(
            user_id=user.id,
            family_id=family_id,
            token_hash=hash_opaque_token(raw_refresh, self._settings.jwt_secret_key),
            expires_at=now + timedelta(days=self._settings.refresh_token_expire_days),
            device_label=device_label,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        return AuthTokenResponse(
            access_token=access_token,
            refresh_token=raw_refresh,
            expires_in=expires_in,
            user=to_user_summary(user),
        )
