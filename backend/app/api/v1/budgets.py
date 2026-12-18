"""User-isolated budget management routes."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.budgets import (
    BudgetCreateRequest,
    BudgetListResponse,
    BudgetResponse,
    BudgetUpdateRequest,
)
from app.services.budget_service import BudgetService

router = APIRouter(prefix="/budgets", tags=["Budgets"])


@router.get("", response_model=BudgetListResponse)
def list_budgets(
    include_inactive: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetListResponse:
    return BudgetService(db).list_budgets(current_user.id, include_inactive=include_inactive)


@router.post("", response_model=BudgetResponse, status_code=status.HTTP_201_CREATED)
def create_budget(
    payload: BudgetCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> BudgetResponse:
    return BudgetService(db).create_budget(current_user.id, payload, request_id=request_id)


@router.get("/{budget_id}", response_model=BudgetResponse)
def get_budget(
    budget_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetResponse:
    return BudgetService(db).get_budget(current_user.id, budget_id)


@router.patch("/{budget_id}", response_model=BudgetResponse)
def update_budget(
    budget_id: uuid.UUID,
    payload: BudgetUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> BudgetResponse:
    return BudgetService(db).update_budget(
        current_user.id, budget_id, payload, request_id=request_id
    )


@router.delete("/{budget_id}", response_model=BudgetResponse)
def archive_budget(
    budget_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> BudgetResponse:
    return BudgetService(db).archive_budget(current_user.id, budget_id, request_id=request_id)
