"""Shared API error envelope and domain enum contracts."""

from __future__ import annotations

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class TransactionType(StrEnum):
    """Explicit ledger transaction classification."""

    INCOME = "income"
    EXPENSE = "expense"
    TRANSFER = "transfer"
    REFUND = "refund"
    REVERSAL = "reversal"
    ADJUSTMENT = "adjustment"


class TransactionStatus(StrEnum):
    """Explicit ledger transaction lifecycle state."""

    PENDING = "pending"
    POSTED = "posted"
    VOIDED = "voided"
    RECONCILED = "reconciled"


class ErrorDetail(BaseModel):
    """Structured error body returned by all API exceptions."""

    code: str
    message: str
    details: list[dict[str, Any]] = Field(default_factory=list)
    request_id: str | None = None


class ErrorResponse(BaseModel):
    """Top-level standard error envelope."""

    error: ErrorDetail
