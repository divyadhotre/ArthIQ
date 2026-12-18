"""Pydantic schemas for user-scoped budgets and active-cycle spending evaluation."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney, PositiveExactMoney

BudgetPeriodType = Literal["monthly", "weekly"]


class BudgetCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    limit_amount: PositiveExactMoney
    currency: CurrencyCode = "INR"
    period_type: BudgetPeriodType = "monthly"
    alert_threshold_pct: int = Field(default=80, ge=1, le=100)
    category_ids: list[uuid.UUID] = Field(default_factory=list, max_length=32)


class BudgetUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    limit_amount: PositiveExactMoney | None = None
    alert_threshold_pct: int | None = Field(default=None, ge=1, le=100)
    is_active: bool | None = None
    category_ids: list[uuid.UUID] | None = Field(default=None, max_length=32)


class BudgetResponse(BaseModel):
    id: uuid.UUID
    name: str
    period_type: str
    limit_amount: ExactMoney
    currency: str
    alert_threshold_pct: int
    is_active: bool
    category_ids: list[uuid.UUID]
    period_start: date
    period_end: date
    spent_amount: ExactMoney
    remaining_amount: ExactMoney
    utilization_pct: ExactMoney
    is_alert_triggered: bool
    is_exceeded: bool
    created_at: datetime
    updated_at: datetime


class BudgetListResponse(BaseModel):
    items: list[BudgetResponse]
    total: int
