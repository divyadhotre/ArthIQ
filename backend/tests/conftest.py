"""Shared pytest fixtures for ArthIQ backend unit and PostgreSQL integration tests."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import app.models  # noqa: F401
import pytest
from app.core.config import Settings
from app.core.database import build_engine, create_session_factory, get_db
from app.core.seed import seed_system_reference_data
from app.main import create_app
from app.models.base import Base
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker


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


@pytest.fixture
def local_engine(tmp_path: Path) -> Generator[Engine, None, None]:
    """Isolated relational engine (PostgreSQL if ARTHIQ_TEST_DATABASE_URL set, else temp SQLite)."""
    pg_url = os.environ.get("ARTHIQ_TEST_DATABASE_URL")
    if pg_url:
        engine = build_engine(pg_url)
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
    else:
        db_file = tmp_path / "arthiq_unit.sqlite"
        engine = build_engine(f"sqlite:///{db_file}")
        Base.metadata.create_all(bind=engine)

    factory = create_session_factory(engine)
    with factory() as session:
        seed_system_reference_data(session)
        session.commit()

    try:
        yield engine
    finally:
        if pg_url:
            Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture
def db_session_factory(local_engine: Engine) -> sessionmaker[Session]:
    return create_session_factory(local_engine)


@pytest.fixture
def api_client(
    test_settings: Settings, db_session_factory: sessionmaker[Session]
) -> Generator[TestClient, None, None]:
    """Full FastAPI TestClient backed by isolated test database."""
    app = create_app(settings=test_settings)

    def _override_get_db() -> Generator[Session, None, None]:
        session = db_session_factory()
        try:
            yield session
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as tc:
        yield tc


@pytest.fixture
def pg_engine() -> Generator[Engine, None, None]:
    """Real PostgreSQL 16/18 integration engine driven via ARTHIQ_TEST_DATABASE_URL."""
    pg_url = os.environ.get("ARTHIQ_TEST_DATABASE_URL")
    if not pg_url:
        pytest.skip("ARTHIQ_TEST_DATABASE_URL is not configured for PostgreSQL integration tests")

    engine = build_engine(pg_url)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    Base.metadata.create_all(bind=engine)

    factory = create_session_factory(engine)
    with factory() as session:
        seed_system_reference_data(session)
        session.commit()

    try:
        yield engine
    finally:
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
        engine.dispose()
