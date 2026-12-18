"""Financial account management endpoints under /api/v1/accounts."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.accounts import (
    AccountCreateRequest,
    AccountListResponse,
    AccountResponse,
    AccountUpdateRequest,
)
from app.services.account_service import AccountService

router = APIRouter(prefix="/accounts", tags=["Accounts"])


@router.get("", response_model=AccountListResponse, summary="List user financial accounts")
def list_accounts(
    include_archived: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountListResponse:
    return AccountService(db).list_accounts(current_user.id, include_archived=include_archived)


@router.post(
    "",
    response_model=AccountResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a financial account with optional opening balance",
)
def create_account(
    payload: AccountCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountResponse:
    return AccountService(db).create_account(
        current_user.id,
        payload,
        request_id=get_request_id(),
    )


@router.get(
    "/{account_id}", response_model=AccountResponse, summary="Get account and derived balances"
)
def get_account(
    account_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountResponse:
    return AccountService(db).get_account(current_user.id, account_id)


@router.patch("/{account_id}", response_model=AccountResponse, summary="Update account metadata")
def update_account(
    account_id: uuid.UUID,
    payload: AccountUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountResponse:
    return AccountService(db).update_account(
        current_user.id,
        account_id,
        payload,
        request_id=get_request_id(),
    )


@router.delete("/{account_id}", response_model=AccountResponse, summary="Archive account safely")
def archive_account(
    account_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountResponse:
    return AccountService(db).archive_account(
        current_user.id,
        account_id,
        request_id=get_request_id(),
    )
