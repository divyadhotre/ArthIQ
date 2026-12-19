"""Pydantic schemas for Savings Goals and earmarked goal contributions."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney, PositiveExactMoney

GoalStatus = Literal["active", "completed", "archived"]
ContributionDirection = Literal["contribution", "withdrawal"]


class GoalCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    target_amount: PositiveExactMoney
    currency: CurrencyCode = "INR"
    target_date: date
    planned_monthly_contribution: PositiveExactMoney | None = None
    linked_account_id: uuid.UUID | None = None


class GoalUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=140)
    target_amount: PositiveExactMoney | None = None
    target_date: date | None = None
    planned_monthly_contribution: PositiveExactMoney | None = None
    linked_account_id: uuid.UUID | None = None
    status: GoalStatus | None = None


class GoalContributionCreateRequest(BaseModel):
    amount: PositiveExactMoney
    direction: ContributionDirection = "contribution"
    transaction_id: uuid.UUID | None = None
    contributed_at: datetime | None = None


class GoalContributionResponse(BaseModel):
    id: uuid.UUID
    goal_id: uuid.UUID
    transaction_id: uuid.UUID | None
    amount: ExactMoney
    currency: str
    contributed_at: datetime


class GoalResponse(BaseModel):
    id: uuid.UUID
    name: str
    linked_account_id: uuid.UUID | None
    target_amount: ExactMoney
    contributed_amount: ExactMoney
    remaining_amount: ExactMoney
    progress_pct: ExactMoney
    required_monthly_saving: ExactMoney
    days_remaining: int
    currency: str
    target_date: date
    planned_monthly_contribution: ExactMoney | None
    status: str
    contributions_count: int
    recent_contributions: list[GoalContributionResponse] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class GoalListResponse(BaseModel):
    items: list[GoalResponse]
    total: int
    total_target_amount: ExactMoney
    total_contributed_amount: ExactMoney
