"""User-isolated Machine Learning Intelligence routes."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.ml import (
    AnomalyListResponse,
    AnomalyResolveRequest,
    BudgetOverrunResponse,
    CategorizeBatchResponse,
    CategorizeRequest,
    CategoryFeedbackRequest,
    CategoryFeedbackResponse,
    ExpenseForecastResponse,
    MerchantResolveRequest,
    MerchantResolveResponse,
    MLStatusResponse,
    RecurringConfirmRequest,
    RecurringListResponse,
    SpendingBehaviourResponse,
)
from app.services.ml_service import MLIntelligenceService

router = APIRouter(prefix="/ml", tags=["ML Intelligence"])


@router.get("/status", response_model=MLStatusResponse)
def get_ml_status(
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MLStatusResponse:
    return MLIntelligenceService(db).get_status()


@router.post("/categorize", response_model=CategorizeBatchResponse)
def categorize_transactions(
    payload: CategorizeRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CategorizeBatchResponse:
    return MLIntelligenceService(db).categorize_batch(current_user.id, payload)


@router.post("/feedback/category", response_model=CategoryFeedbackResponse)
def submit_category_feedback(
    payload: CategoryFeedbackRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> CategoryFeedbackResponse:
    return MLIntelligenceService(db).submit_category_feedback(
        current_user.id, payload, request_id=request_id
    )


@router.post("/merchants/resolve", response_model=MerchantResolveResponse)
def resolve_merchant_name(
    payload: MerchantResolveRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MerchantResolveResponse:
    return MLIntelligenceService(db).resolve_merchant_text(current_user.id, payload.raw_text)


@router.get("/anomalies", response_model=AnomalyListResponse)
def list_anomalies(
    currency: str = Query(default="INR", min_length=3, max_length=3),
    lookback_days: int = Query(default=90, ge=7, le=365),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnomalyListResponse:
    return MLIntelligenceService(db).list_anomalies(
        current_user.id, currency=currency.upper(), lookback_days=lookback_days
    )


@router.post("/anomalies/{anomaly_id}/resolve")
def resolve_anomaly(
    anomaly_id: uuid.UUID,
    payload: AnomalyResolveRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    return MLIntelligenceService(db).resolve_anomaly(
        current_user.id, anomaly_id, payload, request_id=request_id
    )


@router.get("/recurring", response_model=RecurringListResponse)
def list_recurring_patterns(
    currency: str = Query(default="INR", min_length=3, max_length=3),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RecurringListResponse:
    return MLIntelligenceService(db).list_recurring(current_user.id, currency=currency.upper())


@router.post("/recurring/{pattern_id}/confirm")
def confirm_recurring_pattern(
    pattern_id: uuid.UUID,
    payload: RecurringConfirmRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    return MLIntelligenceService(db).confirm_recurring(
        current_user.id, pattern_id, payload, request_id=request_id
    )


@router.get("/forecast", response_model=ExpenseForecastResponse)
def get_expense_forecast(
    currency: str = Query(default="INR", min_length=3, max_length=3),
    horizon_days: int = Query(default=30, ge=7, le=90),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseForecastResponse:
    return MLIntelligenceService(db).get_expense_forecast(
        current_user.id, currency=currency.upper(), horizon_days=horizon_days
    )


@router.get("/budget-overrun", response_model=BudgetOverrunResponse)
def get_budget_overrun_predictions(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetOverrunResponse:
    return MLIntelligenceService(db).predict_budget_overruns(current_user.id)


@router.get("/insights", response_model=SpendingBehaviourResponse)
def get_spending_behaviour_insights(
    currency: str = Query(default="INR", min_length=3, max_length=3),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SpendingBehaviourResponse:
    return MLIntelligenceService(db).get_spending_insights(
        current_user.id, currency=currency.upper()
    )
