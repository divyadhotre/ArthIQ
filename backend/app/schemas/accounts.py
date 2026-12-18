"""Pydantic v2 schemas for financial accounts and explicitly separated balances."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.core.money import CurrencyCode, ExactMoney


def _validate_non_negative_limit(value: Decimal | None) -> Decimal | None:
    if value is not None and value < Decimal("0"):
        raise ValueError("credit_limit must be zero or positive")
    return value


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

    @field_validator("credit_limit")
    @classmethod
    def check_credit_limit(cls, v: Decimal | None) -> Decimal | None:
        return _validate_non_negative_limit(v)


class AccountUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    institution_name: str | None = Field(default=None, max_length=120)
    masked_number: str | None = Field(default=None, max_length=16)
    credit_limit: ExactMoney | None = None
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("credit_limit")
    @classmethod
    def check_credit_limit(cls, v: Decimal | None) -> Decimal | None:
        return _validate_non_negative_limit(v)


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
