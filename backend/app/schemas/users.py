"""Pydantic v2 schemas for user profile and preferences."""

from __future__ import annotations

import uuid
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator

from app.core.money import CurrencyCode


class UserMeResponse(BaseModel):
    id: uuid.UUID
    email: str
    is_active: bool
    email_verified_at: datetime | None
    last_login_at: datetime | None
    full_name: str
    persona_type: str
    default_currency: str
    timezone: str
    cycle_start_day: int
    onboarding_completed: bool
    theme_mode: str
    ai_copilot_enabled: bool
    ml_personalization_enabled: bool


class UserMeUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=160)
    persona_type: str | None = Field(default=None, max_length=40)
    default_currency: CurrencyCode | None = None
    timezone: str | None = Field(default=None, max_length=64)
    cycle_start_day: int | None = Field(default=None, ge=1, le=28)
    onboarding_completed: bool | None = None
    theme_mode: str | None = Field(default=None, pattern="^(light|dark)$")
    ai_copilot_enabled: bool | None = None
    ml_personalization_enabled: bool | None = None

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        try:
            ZoneInfo(cleaned)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Unknown IANA timezone: {cleaned!r}") from exc
        return cleaned
