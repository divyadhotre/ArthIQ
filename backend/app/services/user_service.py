"""User profile and preference management service."""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.models.identity import User
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.schemas.users import UserMeResponse, UserMeUpdateRequest


class UserService:
    """Manages authenticated user's own profile and preferences."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._users = UserRepository(db)
        self._audit = AuditRepository(db)

    def get_me(self, user_id: uuid.UUID) -> UserMeResponse:
        user = self._users.get_by_id(user_id)
        if user is None or user.profile is None or user.preferences is None:
            raise NotFoundError("User profile not found.")
        return self._to_response(user)

    def update_me(
        self,
        user_id: uuid.UUID,
        payload: UserMeUpdateRequest,
        *,
        request_id: str | None = None,
    ) -> UserMeResponse:
        user = self._users.get_by_id(user_id)
        if user is None or user.profile is None or user.preferences is None:
            raise NotFoundError("User profile not found.")

        updated_fields: list[str] = []
        profile = user.profile
        prefs = user.preferences

        if payload.full_name is not None:
            profile.full_name = payload.full_name.strip()
            updated_fields.append("full_name")
        if payload.persona_type is not None:
            profile.persona_type = payload.persona_type.strip()
            updated_fields.append("persona_type")
        if payload.default_currency is not None:
            profile.default_currency = payload.default_currency
            updated_fields.append("default_currency")
        if payload.timezone is not None:
            profile.timezone = payload.timezone.strip()
            updated_fields.append("timezone")
        if payload.cycle_start_day is not None:
            profile.cycle_start_day = payload.cycle_start_day
            updated_fields.append("cycle_start_day")
        if payload.onboarding_completed is not None:
            profile.onboarding_completed = payload.onboarding_completed
            updated_fields.append("onboarding_completed")
        if payload.theme_mode is not None:
            prefs.theme_mode = payload.theme_mode
            updated_fields.append("theme_mode")
        if payload.ai_copilot_enabled is not None:
            prefs.ai_copilot_enabled = payload.ai_copilot_enabled
            updated_fields.append("ai_copilot_enabled")
        if payload.ml_personalization_enabled is not None:
            prefs.ml_personalization_enabled = payload.ml_personalization_enabled
            updated_fields.append("ml_personalization_enabled")

        self._audit.record(
            user_id=user.id,
            action="user.profile.updated",
            resource_type="user_profile",
            resource_id=str(user.id),
            metadata={"updated_fields": updated_fields},
            request_id=request_id,
        )
        self._db.commit()
        return self._to_response(user)

    @staticmethod
    def _to_response(user: User) -> UserMeResponse:
        assert user.profile is not None
        assert user.preferences is not None
        profile = user.profile
        prefs = user.preferences
        return UserMeResponse(
            id=user.id,
            email=user.email,
            is_active=user.is_active,
            email_verified_at=user.email_verified_at,
            last_login_at=user.last_login_at,
            full_name=profile.full_name,
            persona_type=profile.persona_type,
            default_currency=profile.default_currency,
            timezone=profile.timezone,
            cycle_start_day=profile.cycle_start_day,
            onboarding_completed=profile.onboarding_completed,
            theme_mode=prefs.theme_mode,
            ai_copilot_enabled=prefs.ai_copilot_enabled,
            ml_personalization_enabled=prefs.ml_personalization_enabled,
        )
