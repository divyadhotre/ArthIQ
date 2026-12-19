"""User-isolated Savings Goals & Contribution tracking endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.goals import (
    GoalContributionCreateRequest,
    GoalCreateRequest,
    GoalListResponse,
    GoalResponse,
    GoalUpdateRequest,
)
from app.services.goal_service import GoalService

router = APIRouter(prefix="/goals", tags=["Savings Goals"])


@router.get("", response_model=GoalListResponse)
def list_goals(
    include_archived: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalListResponse:
    return GoalService(db).list_goals(current_user.id, include_archived=include_archived)


@router.post("", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: GoalCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> GoalResponse:
    return GoalService(db).create_goal(current_user.id, payload, request_id=request_id)


@router.get("/{goal_id}", response_model=GoalResponse)
def get_goal(
    goal_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalResponse:
    return GoalService(db).get_goal(current_user.id, goal_id)


@router.patch("/{goal_id}", response_model=GoalResponse)
def update_goal(
    goal_id: uuid.UUID,
    payload: GoalUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> GoalResponse:
    return GoalService(db).update_goal(current_user.id, goal_id, payload, request_id=request_id)


@router.delete("/{goal_id}", response_model=GoalResponse)
def archive_goal(
    goal_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> GoalResponse:
    return GoalService(db).archive_goal(current_user.id, goal_id, request_id=request_id)


@router.post(
    "/{goal_id}/contributions", response_model=GoalResponse, status_code=status.HTTP_201_CREATED
)
def add_goal_contribution(
    goal_id: uuid.UUID,
    payload: GoalContributionCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    db: Session = Depends(get_db),
) -> GoalResponse:
    return GoalService(db).add_contribution(
        current_user.id, goal_id, payload, request_id=request_id
    )
