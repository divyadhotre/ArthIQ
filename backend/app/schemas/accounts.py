"""Pydantic v2 schemas for financial accounts and explicitly separated balances."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney


class AccountCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    account_type_code: str = Field(default="savings", min_length=1, max_length=48)
    custom_account_type_label: str | None = Field(default=None, max_length=80)
    custom_normal_balance: str = Field(default="asset", pattern="^(asset|liability)$")
    currency: CurrencyCode = "INR"
    opening_balance: ExactMoney = "0.0000"  # type: ignore[assignment]
    opening_balance_date: date | None = None
    institution_name: str | None = Field(default=None, max_length=120)
    masked_number: str | None = Field(default=None, max_length=16)
    credit_limit: ExactMoney | None = None
    notes: str | None = Field(default=None, max_length=1000)


class AccountUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    institution_name: str | None = Field(default=None, max_length=120)
    masked_number: str | None = Field(default=None, max_length=16)
    credit_limit: ExactMoney | None = None
    notes: str | None = Field(default=None, max_length=1000)


class AccountBalanceResponse(BaseModel):
    currency: str
    ledger_balance: ExactMoney
    available_balance: ExactMoney
    reconciled_balance: ExactMoney
    pending_debits: ExactMoney
    pending_credits: ExactMoney


class AccountResponse(BaseModel):
    id: uuid.UUID
    name: str
    account_type_code: str
    account_type_label: str
    normal_balance: str
    currency: str
    opening_balance: ExactMoney
    opening_balance_date: date
    institution_name: str | None
    masked_number: str | None
    credit_limit: ExactMoney | None
    notes: str | None
    is_archived: bool
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
    balances: AccountBalanceResponse


class AccountListResponse(BaseModel):
    items: list[AccountResponse]
    total: int
