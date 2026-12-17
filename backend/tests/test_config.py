"""Tests for configuration validation and production safety checks."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_default_settings_use_inr_and_api_v1() -> None:
    settings = Settings(_env_file=None)
    assert settings.default_currency == "INR"
    assert settings.api_v1_prefix == "/api/v1"
    assert settings.access_token_expire_minutes == 15
    assert settings.refresh_token_expire_days == 14


def test_currency_is_normalized_to_uppercase() -> None:
    settings = Settings(_env_file=None, default_currency=" inr ")
    assert settings.default_currency == "INR"


def test_invalid_currency_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, default_currency="RUPEE")


def test_production_rejects_placeholder_secret() -> None:
    with pytest.raises(ValidationError, match="jwt_secret_key"):
        Settings(
            _env_file=None,
            app_env="production",
            app_debug=False,
            jwt_secret_key="CHANGE_ME_LOCAL_DEV_ONLY_AT_LEAST_32_CHARS",
            database_url="postgresql+psycopg://arthiq:real_pass@db:5432/arthiq",
        )


def test_production_rejects_debug_mode() -> None:
    with pytest.raises(ValidationError, match="app_debug"):
        Settings(
            _env_file=None,
            app_env="production",
            app_debug=True,
            jwt_secret_key="a_very_secure_non_placeholder_secret_key_32_plus",
            database_url="postgresql+psycopg://arthiq:real_pass@db:5432/arthiq",
        )


def test_safe_summary_omits_secrets() -> None:
    settings = Settings(
        _env_file=None,
        jwt_secret_key="super_secret_value_that_must_not_leak_32_chars",
        llm_api_key="sk-secret-value",
    )
    summary = settings.safe_summary()
    assert "jwt_secret_key" not in summary
    assert "llm_api_key" not in summary
    assert "database_url" not in summary
