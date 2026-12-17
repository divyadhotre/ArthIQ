"""Liveness and readiness endpoints under /api/v1/health."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.health import DependencyStatus, HealthResponse, ReadinessResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=HealthResponse, summary="Service liveness check")
def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return process liveness metadata without hitting external services."""
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        default_currency=settings.default_currency,
        timestamp=datetime.now(UTC),
    )


@router.get("/ready", response_model=ReadinessResponse, summary="Service readiness check")
def get_readiness(settings: Settings = Depends(get_settings)) -> ReadinessResponse:
    """Report configuration readiness for backing dependencies.

    Database and Redis TCP probes will be wired in Phase 02 when migrations
    and active connection pools are introduced.
    """
    checks = {
        "database": DependencyStatus(
            configured=bool(settings.database_url),
            status="not_checked",
            detail="Database schema & live connection pool scheduled for Phase 02",
        ),
        "redis": DependencyStatus(
            configured=bool(settings.redis_url),
            status="not_checked",
            detail="Redis cache & rate-limiter wiring scheduled for Phase 02/05",
        ),
    }
    return ReadinessResponse(
        status="ready",
        checks=checks,
        timestamp=datetime.now(UTC),
    )
