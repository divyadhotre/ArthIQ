"""Financial transaction endpoints under /api/v1/transactions."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id
from app.core.database import get_db
from app.schemas.common import TransactionStatus, TransactionType
from app.schemas.transactions import (
    CategoryCreateRequest,
    CategoryResponse,
    TransactionCreateRequest,
    TransactionCreateResponse,
    TransactionHistoryResponse,
    TransactionListResponse,
    TransactionResponse,
    TransactionSummaryResponse,
    TransactionUpdateRequest,
)
from app.services.transaction_service import TransactionService

router = APIRouter(prefix="/transactions", tags=["Transactions"])


@router.get(
    "", response_model=TransactionListResponse, summary="List paginated and filtered transactions"
)
def list_transactions(
    account_id: uuid.UUID | None = Query(default=None),
    transaction_type: TransactionType | None = Query(default=None),
    tx_status: TransactionStatus | None = Query(default=None, alias="status"),
    category_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=200),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    min_amount: Decimal | None = Query(default=None),
    max_amount: Decimal | None = Query(default=None),
    sort_by: Literal["transaction_date", "amount", "created_at"] = Query(
        default="transaction_date"
    ),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionListResponse:
    return TransactionService(db).list_transactions(
        current_user.id,
        account_id=account_id,
        transaction_type=transaction_type.value if transaction_type else None,
        status=tx_status.value if tx_status else None,
        category_id=category_id,
        search_query=q,
        date_from=date_from,
        date_to=date_to,
        min_amount=min_amount,
        max_amount=max_amount,
        sort_by=sort_by,
        sort_order=sort_order,
        limit=limit,
        offset=offset,
    )


@router.post(
    "",
    response_model=TransactionCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary=(
        "Create a financial transaction "
        "(income, expense, transfer, refund, reversal, adjustment)"
    ),
)
def create_transaction(
    payload: TransactionCreateRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionCreateResponse:
    return TransactionService(db).create_transaction(
        current_user.id,
        payload,
        idempotency_key=idempotency_key,
        request_id=get_request_id(),
    )


@router.get(
    "/summary",
    response_model=TransactionSummaryResponse,
    summary="Get transfer-neutral Decimal cash-flow summary",
)
def get_transaction_summary(
    account_id: uuid.UUID | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionSummaryResponse:
    return TransactionService(db).get_summary(
        current_user.id,
        account_id=account_id,
        date_from=date_from,
        date_to=date_to,
    )


@router.get(
    "/search",
    response_model=TransactionListResponse,
    summary="Search transactions by merchant, description, or notes",
)
def search_transactions(
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionListResponse:
    return TransactionService(db).list_transactions(
        current_user.id,
        search_query=q,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/categories",
    response_model=list[CategoryResponse],
    summary="List system and user-defined transaction categories",
)
def list_categories(
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CategoryResponse]:
    return TransactionService(db).list_categories(current_user.id)


@router.post(
    "/categories",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a custom user transaction category",
)
def create_category(
    payload: CategoryCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CategoryResponse:
    return TransactionService(db).create_category(current_user.id, payload)


@router.get(
    "/{transaction_id}", response_model=TransactionResponse, summary="Get transaction details"
)
def get_transaction(
    transaction_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionResponse:
    return TransactionService(db).get_transaction(current_user.id, transaction_id)


@router.patch(
    "/{transaction_id}", response_model=TransactionResponse, summary="Update transaction metadata"
)
def update_transaction(
    transaction_id: uuid.UUID,
    payload: TransactionUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionResponse:
    return TransactionService(db).update_transaction(
        current_user.id,
        transaction_id,
        payload,
        request_id=get_request_id(),
    )


@router.delete(
    "/{transaction_id}",
    response_model=TransactionResponse,
    summary="Void transaction safely preserving audit history",
)
def void_transaction(
    transaction_id: uuid.UUID,
    reason: str | None = Query(default=None, max_length=240),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionResponse:
    return TransactionService(db).void_transaction(
        current_user.id,
        transaction_id,
        reason=reason,
        request_id=get_request_id(),
    )


@router.get(
    "/{transaction_id}/history",
    response_model=list[TransactionHistoryResponse],
    summary="Get immutable edit/void history for a transaction",
)
def get_transaction_history(
    transaction_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TransactionHistoryResponse]:
    return TransactionService(db).get_history(current_user.id, transaction_id)
