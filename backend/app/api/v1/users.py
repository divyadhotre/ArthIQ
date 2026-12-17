"""Authenticated user profile and preference endpoints under /api/v1/users."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.users import UserMeResponse, UserMeUpdateRequest
from app.services.user_service import UserService

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserMeResponse, summary="Get authenticated user profile")
def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMeResponse:
    return UserService(db).get_me(current_user.id)


@router.patch("/me", response_model=UserMeResponse, summary="Update authenticated user profile")
def update_me(
    payload: UserMeUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMeResponse:
    return UserService(db).update_me(
        current_user.id,
        payload,
        request_id=get_request_id(),
    )
