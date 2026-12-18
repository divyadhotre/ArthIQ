"""Pydantic v2 schemas for statement/receipt imports, staged row review, and confirmation."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.core.money import CurrencyCode, ExactMoney, PositiveExactMoney
from app.schemas.common import TransactionType


class ExtractedFieldResponse(BaseModel):
    field_name: str
    field_value: str
    confidence: str


class ImportRowResponse(BaseModel):
    id: uuid.UUID
    row_index: int
    parsed_date: date | None
    parsed_amount: ExactMoney
    parsed_currency: str
    transaction_type: str
    direction: str
    merchant_name: str | None
    parsed_description: str
    normalized_description: str
    external_ref: str | None
    tax_amount: ExactMoney | None
    suggested_category_id: uuid.UUID | None
    confidence: str | None
    duplicate_status: str
    matched_transaction_id: uuid.UUID | None
    counterparty_account_id: uuid.UUID | None
    linked_transaction_id: uuid.UUID | None
    validation_errors: list[str]
    is_excluded: bool
    user_corrected: bool
    committed_transaction_id: uuid.UUID | None
    review_status: str
    raw_payload: dict[str, object]


class ImportJobSummaryResponse(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    document_id: uuid.UUID | None
    source_format: str
    file_sha256: str
    status: str
    total_rows: int
    committed_rows: int
    duplicate_rows: int
    invalid_rows: int
    stated_closing_balance: ExactMoney | None
    reconciliation_status: str
    reconciliation_diff: ExactMoney | None
    error_message: str | None
    metadata_json: dict[str, object]
    created_at: datetime
    updated_at: datetime
    confirmed_at: datetime | None
    cancelled_at: datetime | None


class ImportBatchDetailResponse(BaseModel):
    import_job: ImportJobSummaryResponse
    rows: list[ImportRowResponse]
    extracted_fields: list[ExtractedFieldResponse] = Field(default_factory=list)


class ImportListResponse(BaseModel):
    items: list[ImportJobSummaryResponse]
    total: int


class ImportRowUpdateRequest(BaseModel):
    parsed_date: date | None = None
    parsed_amount: PositiveExactMoney | None = None
    parsed_currency: CurrencyCode | None = None
    transaction_type: TransactionType | None = None
    direction: Literal["debit", "credit"] | None = None
    merchant_name: str | None = Field(default=None, max_length=160)
    normalized_description: str | None = Field(default=None, min_length=1, max_length=512)
    suggested_category_id: uuid.UUID | None = None
    counterparty_account_id: uuid.UUID | None = None
    linked_transaction_id: uuid.UUID | None = None
    is_excluded: bool | None = None


class ImportConfirmRequest(BaseModel):
    selected_row_ids: list[uuid.UUID] | None = None
    acknowledge_reconciliation_discrepancy: bool = False
    reviewer_notes: str | None = Field(default=None, max_length=500)


class ImportConfirmResponse(BaseModel):
    import_job: ImportJobSummaryResponse
    committed_transaction_ids: list[uuid.UUID]
    skipped_count: int


def format_decimal_4(val: Decimal | None) -> str | None:
    return f"{val:.4f}" if val is not None else None
