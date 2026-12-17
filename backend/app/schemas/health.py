"""Health and readiness response schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Liveness endpoint response."""

    status: Literal["ok"]
    service: str
    version: str
    environment: str
    default_currency: str
    timestamp: datetime


class DependencyStatus(BaseModel):
    """Status of an external infrastructure dependency."""

    configured: bool
    status: Literal["ready", "not_checked", "unavailable"]
    detail: str


class ReadinessResponse(BaseModel):
    """Readiness endpoint response."""

    status: Literal["ready", "degraded"]
    checks: dict[str, DependencyStatus]
    timestamp: datetime
