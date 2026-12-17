"""Shared pytest fixtures for ArthIQ backend tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def test_settings() -> Settings:
    """Provide deterministic test configuration isolated from host .env files."""
    return Settings(
        app_env="test",
        app_debug=False,
        default_currency="INR",
        log_level="WARNING",
        jwt_secret_key="test_secret_key_for_ci_only_at_least_32_characters",
        database_url="postgresql+psycopg://arthiq:test_password@localhost:5432/arthiq_test",
    )


@pytest.fixture
def client(test_settings: Settings) -> TestClient:
    """Return FastAPI TestClient wired with test settings."""
    app = create_app(settings=test_settings)
    return TestClient(app)
