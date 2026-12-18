"""Pydantic v2 schemas for transactions, summaries, search, pagination, and history."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney, PositiveExactMoney
from app.schemas.common import TransactionStatus, TransactionType


class TransactionCreateRequest(BaseModel):
    account_id: uuid.UUID
    counterparty_account_id: uuid.UUID | None = None
    amount: PositiveExactMoney
    currency: CurrencyCode = "INR"
    transaction_type: TransactionType
    direction: Literal["debit", "credit"] | None = None
    merchant_name: str | None = Field(default=None, max_length=160)
    description: str = Field(min_length=1, max_length=512)
    category_id: uuid.UUID | None = None
    transaction_date: datetime
    posting_date: date | None = None
    status: TransactionStatus = TransactionStatus.POSTED
    source: str = Field(default="manual", max_length=40)
    linked_transaction_id: uuid.UUID | None = None
    user_confirmed: bool = True
    notes: str | None = Field(default=None, max_length=1000)


class TransactionUpdateRequest(BaseModel):
    merchant_name: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, min_length=1, max_length=512)
    category_id: uuid.UUID | None = None
    posting_date: date | None = None
    status: TransactionStatus | None = None
    user_confirmed: bool | None = None
    notes: str | None = Field(default=None, max_length=1000)
    reason: str | None = Field(default=None, max_length=240)
    expected_updated_at: datetime | None = None


class TransactionResponse(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    counterparty_account_id: uuid.UUID | None
    amount: ExactMoney
    currency: str
    transaction_type: str
    direction: str
    merchant_id: uuid.UUID | None
    merchant_name: str | None
    description: str
    category_id: uuid.UUID | None
    transaction_date: datetime
    posting_date: date | None
    status: str
    source: str
    linked_transaction_id: uuid.UUID | None
    transfer_group_id: uuid.UUID | None
    user_confirmed: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime


class TransactionCreateResponse(BaseModel):
    transaction: TransactionResponse
    paired_transaction: TransactionResponse | None = None


class TransactionListResponse(BaseModel):
    items: list[TransactionResponse]
    total: int
    limit: int
    offset: int


class TransactionSummaryResponse(BaseModel):
    currency: str
    gross_income: ExactMoney
    gross_expense: ExactMoney
    total_refunds: ExactMoney
    net_expense: ExactMoney
    net_reversals: ExactMoney
    net_adjustments: ExactMoney
    internal_transfer_volume: ExactMoney
    net_cash_flow: ExactMoney
    savings_rate_pct: ExactMoney
    transaction_count: int


class TransactionHistoryResponse(BaseModel):
    id: uuid.UUID
    change_type: str
    changed_fields: dict[str, object]
    reason: str | None
    changed_at: datetime


class CategoryResponse(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    kind: Literal["income", "expense", "transfer", "system"]
    is_system: bool


class CategoryCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: Literal["income", "expense", "transfer"] = "expense"
