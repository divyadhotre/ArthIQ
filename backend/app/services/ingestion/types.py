"""Shared typed data structures returned by CSV, PDF, and Receipt OCR parsers."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal


@dataclass
class ExtractedFieldRecord:
    """Individual extracted key-value field with parser/OCR confidence."""

    field_name: str
    field_value: str
    confidence: Decimal


@dataclass
class ParsedCandidateRow:
    """Single extracted candidate transaction row before DB staging."""

    row_index: int
    raw_payload: dict[str, object]
    parsed_date: date | None
    parsed_amount: Decimal
    parsed_currency: str
    direction: str
    raw_description: str
    external_ref: str | None = None
    tax_amount: Decimal | None = None
    confidence: Decimal = Decimal("0.9000")
    validation_errors: list[str] = field(default_factory=list)


@dataclass
class ParsedImportOutput:
    """Uniform output returned by every ingestion parser."""

    processor: str
    rows: list[ParsedCandidateRow] = field(default_factory=list)
    extracted_fields: list[ExtractedFieldRecord] = field(default_factory=list)
    stated_closing_balance: Decimal | None = None
    warnings: list[str] = field(default_factory=list)
