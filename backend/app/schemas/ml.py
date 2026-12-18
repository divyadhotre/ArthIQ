"""Pydantic schemas for ML categorisation, merchant resolution, anomalies & insights."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney
from app.schemas.common import TransactionType


class CategorizeItemInput(BaseModel):
    client_ref: str | None = Field(default=None, max_length=64)
    description: str = Field(min_length=1, max_length=512)
    merchant_name: str | None = Field(default=None, max_length=160)
    transaction_type: TransactionType = TransactionType.EXPENSE
    amount: ExactMoney = Decimal("0.0000")


class CategorizeRequest(BaseModel):
    items: list[CategorizeItemInput] = Field(min_length=1, max_length=100)
    confidence_threshold: float = Field(default=0.42, ge=0.10, le=0.95)


class CategoryAlternativeSchema(BaseModel):
    category_id: uuid.UUID | None
    category_slug: str
    category_name: str
    confidence: float


class CategorizePredictionResponse(BaseModel):
    client_ref: str | None
    predicted_category_id: uuid.UUID | None
    predicted_category_slug: str | None
    predicted_category_name: str | None
    confidence: float
    is_unknown: bool
    source: str
    normalized_text: str
    top_alternatives: list[CategoryAlternativeSchema]
    explanation: str
    model_version: str


class CategorizeBatchResponse(BaseModel):
    predictions: list[CategorizePredictionResponse]
    model_version: str


class CategoryFeedbackRequest(BaseModel):
    transaction_id: uuid.UUID | None = None
    description: str | None = Field(default=None, max_length=512)
    merchant_name: str | None = Field(default=None, max_length=160)
    corrected_category_id: uuid.UUID
    create_rule: bool = True
    rule_pattern: str | None = Field(default=None, max_length=200)
    reason: str | None = Field(default=None, max_length=240)


class CategoryFeedbackResponse(BaseModel):
    transaction_updated: bool
    rule_created: bool
    rule_id: uuid.UUID | None
    corrected_category_id: uuid.UUID
    corrected_category_slug: str
    message: str


class MerchantResolveRequest(BaseModel):
    raw_text: str = Field(min_length=1, max_length=512)


class MerchantResolveResponse(BaseModel):
    raw_text: str
    canonical_name: str | None
    normalized_key: str
    matched_merchant_id: uuid.UUID | None
    confidence: float
    match_source: str
    explanation: str


class AnomalyItemResponse(BaseModel):
    id: uuid.UUID
    transaction_id: uuid.UUID
    transaction_date: datetime
    description: str
    merchant_name: str | None
    category_slug: str | None
    amount: ExactMoney
    currency: str
    severity: Literal["low", "medium", "high"]
    score: float
    reason_codes: list[str]
    resolution_status: str
    explanation: str


class AnomalyListResponse(BaseModel):
    data_sufficiency: str
    analyzed_count: int
    items: list[AnomalyItemResponse]
    message: str


class AnomalyResolveRequest(BaseModel):
    resolution_status: Literal["open", "confirmed_unusual", "dismissed"]
    notes: str | None = Field(default=None, max_length=240)


class RecurringPatternResponse(BaseModel):
    id: uuid.UUID
    merchant_id: uuid.UUID | None
    label: str
    cadence: str
    expected_amount: ExactMoney
    currency: str
    next_expected_date: date | None
    confidence: float
    status: str
    occurrence_count: int
    explanation: str


class RecurringListResponse(BaseModel):
    items: list[RecurringPatternResponse]
    total: int


class RecurringConfirmRequest(BaseModel):
    status: Literal["confirmed", "dismissed", "detected"]
    notes: str | None = Field(default=None, max_length=240)


class ForecastPointResponse(BaseModel):
    forecast_date: date
    p10_expense: ExactMoney
    p50_expense: ExactMoney
    p90_expense: ExactMoney
    recurring_component: ExactMoney
    discretionary_component: ExactMoney


class ExpenseForecastResponse(BaseModel):
    currency: CurrencyCode
    horizon_days: int
    data_sufficiency: str
    history_days: int
    active_expense_days: int
    model_version: str
    predicted_total_p10: ExactMoney
    predicted_total_p50: ExactMoney
    predicted_total_p90: ExactMoney
    backtest_daily_mae: ExactMoney | None
    warning: str | None
    explanation: str
    daily_points: list[ForecastPointResponse]


class BudgetOverrunItemResponse(BaseModel):
    budget_id: uuid.UUID
    budget_name: str
    currency: str
    limit_amount: ExactMoney
    actual_spent_to_date: ExactMoney
    upcoming_recurring_amount: ExactMoney
    predicted_remaining_discretionary: ExactMoney
    projected_total_spend: ExactMoney
    projected_variance: ExactMoney
    overrun_probability: float
    risk_level: Literal["on_track", "watch", "high_risk", "exceeded"]
    explanation: str


class BudgetOverrunResponse(BaseModel):
    items: list[BudgetOverrunItemResponse]
    total: int


class CategoryBehaviourTrendResponse(BaseModel):
    category_slug: str
    category_name: str
    current_window_spend: ExactMoney
    previous_window_spend: ExactMoney
    delta_amount: ExactMoney
    delta_pct: ExactMoney | None
    share_of_expense_pct: ExactMoney


class SpendingRecommendationResponse(BaseModel):
    code: str
    title: str
    detail: str
    estimated_monthly_impact: ExactMoney | None
    currency: str


class SpendingBehaviourResponse(BaseModel):
    currency: str
    data_sufficiency: str
    current_30d_expense: ExactMoney
    previous_30d_expense: ExactMoney
    current_30d_income: ExactMoney
    recurring_commitment_total: ExactMoney
    recurring_share_of_expense_pct: ExactMoney
    weekend_share_pct: ExactMoney
    category_trends: list[CategoryBehaviourTrendResponse]
    recommendations: list[SpendingRecommendationResponse]


class MLStatusResponse(BaseModel):
    active_model_name: str
    active_model_version: str | None
    dataset_manifest_hash: str | None
    feature_schema_version: str | None
    registered_metrics: dict[str, object]
    monitoring: dict[str, object]
