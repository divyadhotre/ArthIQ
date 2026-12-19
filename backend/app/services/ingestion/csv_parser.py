"""Flexible Indian & generic bank CSV statement parser."""

from __future__ import annotations

import csv
import io
from decimal import Decimal

from app.core.exceptions import DomainValidationError
from app.services.ingestion.types import ParsedCandidateRow, ParsedImportOutput
from app.services.normalisation import parse_decimal_amount, parse_indian_date

HEADER_ALIASES: dict[str, tuple[str, ...]] = {
    "date": (
        "date",
        "txn date",
        "transaction date",
        "value date",
        "posting date",
        "trans date",
        "tran date",
    ),
    "description": (
        "description",
        "narration",
        "particulars",
        "remarks",
        "transaction remarks",
        "details",
        "memo",
    ),
    "debit": (
        "debit",
        "withdrawal",
        "withdrawal amt",
        "withdrawal amt.",
        "withdrawal amount",
        "dr",
        "debit amount",
    ),
    "credit": (
        "credit",
        "deposit",
        "deposit amt",
        "deposit amt.",
        "deposit amount",
        "cr",
        "credit amount",
    ),
    "amount": ("amount", "txn amount", "transaction amount", "amt"),
    "type": ("type", "dr/cr", "cr/dr", "direction", "txn type"),
    "currency": ("currency", "ccy", "curr"),
    "reference": ("ref", "ref no", "reference", "chq./ref.no.", "utr", "txn id", "cheque no"),
    "balance": ("balance", "closing balance", "running balance", "available balance"),
}


def decode_csv_bytes(raw_bytes: bytes) -> tuple[str, str]:
    """Detect text encoding cleanly across UTF-8 BOM, UTF-8, CP1252, and Latin-1."""
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(encoding), encoding
        except UnicodeDecodeError:
            continue
    raise DomainValidationError(
        "Unable to decode CSV text encoding.", error_code="CSV_ENCODING_ERROR"
    )


def detect_delimiter(sample: str) -> str:
    """Sniff CSV delimiter safely across comma, semicolon, tab, and pipe."""
    try:
        dialect = csv.Sniffer().sniff(sample[:4096], delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        return ","


def _resolve_header_map(
    headers: list[str], explicit_mapping: dict[str, str] | None = None
) -> dict[str, int]:
    normalized_headers = [h.strip().lower() for h in headers]
    resolved: dict[str, int] = {}

    if explicit_mapping:
        for logical_key, col_name in explicit_mapping.items():
            target = col_name.strip().lower()
            if target in normalized_headers:
                resolved[logical_key] = normalized_headers.index(target)

    for logical_key, aliases in HEADER_ALIASES.items():
        if logical_key in resolved:
            continue
        for idx, hdr in enumerate(normalized_headers):
            if hdr in aliases:
                resolved[logical_key] = idx
                break

    return resolved


def parse_csv_statement(
    raw_bytes: bytes,
    *,
    default_currency: str = "INR",
    column_mapping: dict[str, str] | None = None,
) -> ParsedImportOutput:
    """Parse bank or wallet CSV statements into candidate rows with row-level error reporting."""
    text, encoding = decode_csv_bytes(raw_bytes)
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if len(lines) < 2:
        raise DomainValidationError(
            "CSV must include a header row and at least one transaction row.",
            error_code="CSV_EMPTY_OR_NO_ROWS",
        )

    delimiter = detect_delimiter("\n".join(lines[:10]))
    reader = csv.reader(io.StringIO("\n".join(lines)), delimiter=delimiter)
    rows_raw = list(reader)

    # Locate the first row that looks like a header (handles bank metadata preamble lines)
    header_idx = 0
    col_map: dict[str, int] = {}
    for idx, row in enumerate(rows_raw[:15]):
        candidate_map = _resolve_header_map(row, explicit_mapping=column_mapping)
        has_date = "date" in candidate_map
        has_desc = "description" in candidate_map
        has_amt = "amount" in candidate_map or "debit" in candidate_map or "credit" in candidate_map
        if has_date and has_desc and has_amt:
            header_idx = idx
            col_map = candidate_map
            break

    if not col_map:
        raise DomainValidationError(
            "Could not locate required CSV columns "
            "(Date, Description/Narration, and Amount or Debit/Credit).",
            error_code="CSV_MISSING_COLUMNS",
        )

    headers = [h.strip() for h in rows_raw[header_idx]]
    parsed_rows: list[ParsedCandidateRow] = []
    last_balance: Decimal | None = None

    for offset_idx, raw_cells in enumerate(rows_raw[header_idx + 1 :], start=1):
        if not any(cell.strip() for cell in raw_cells):
            continue
        padded = raw_cells + [""] * max(0, len(headers) - len(raw_cells))
        raw_dict: dict[str, object] = {
            headers[i] or f"col_{i}": padded[i].strip() for i in range(len(headers))
        }

        row_errors: list[str] = []
        raw_date = padded[col_map["date"]].strip()
        raw_desc = padded[col_map["description"]].strip()

        # Skip non-transaction opening/closing balance summary footer rows in bank CSV exports
        if not raw_date and raw_desc.lower().startswith(
            ("opening balance", "closing balance", "total", "brought forward", "carried forward")
        ):
            if "closing balance" in raw_desc.lower() and "balance" in col_map:
                bal_raw = padded[col_map["balance"]].strip()
                bal_amt, bal_dir, _ = (
                    parse_decimal_amount(bal_raw) if bal_raw else (None, None, None)
                )
                if bal_amt is not None:
                    last_balance = -bal_amt if bal_dir == "debit" else bal_amt
            continue

        parsed_date = parse_indian_date(raw_date)
        if parsed_date is None:
            row_errors.append(f"Unparseable date: {raw_date!r}")

        if not raw_desc:
            row_errors.append("Missing transaction description")

        # Resolve amount & debit/credit direction
        amount: Decimal | None = None
        direction: str | None = None
        detected_ccy: str | None = None

        if "debit" in col_map or "credit" in col_map:
            dr_raw = padded[col_map["debit"]].strip() if "debit" in col_map else ""
            cr_raw = padded[col_map["credit"]].strip() if "credit" in col_map else ""
            dr_amt, _, dr_ccy = parse_decimal_amount(dr_raw) if dr_raw else (None, None, None)
            cr_amt, _, cr_ccy = parse_decimal_amount(cr_raw) if cr_raw else (None, None, None)

            if dr_amt and dr_amt > Decimal("0") and cr_amt and cr_amt > Decimal("0"):
                row_errors.append("Row has both Debit and Credit amounts populated")
            elif dr_amt is not None and dr_amt > Decimal("0"):
                amount = dr_amt
                direction = "debit"
                detected_ccy = dr_ccy
            elif cr_amt is not None and cr_amt > Decimal("0"):
                amount = cr_amt
                direction = "credit"
                detected_ccy = cr_ccy
            else:
                row_errors.append("Missing valid positive Debit or Credit amount")
        elif "amount" in col_map:
            amt_raw = padded[col_map["amount"]].strip()
            parsed_amt, amt_dir, amt_ccy = parse_decimal_amount(amt_raw)
            detected_ccy = amt_ccy
            if parsed_amt is None or parsed_amt <= Decimal("0"):
                row_errors.append(f"Invalid or non-positive amount: {amt_raw!r}")
            else:
                amount = parsed_amt
            if "type" in col_map:
                type_raw = padded[col_map["type"]].strip().upper()
                if type_raw in ("CR", "CREDIT", "C", "INCOME", "IN"):
                    direction = "credit"
                elif type_raw in ("DR", "DEBIT", "D", "EXPENSE", "OUT"):
                    direction = "debit"
            if direction is None:
                direction = amt_dir or "debit"

        ccy = default_currency
        if "currency" in col_map and padded[col_map["currency"]].strip():
            cand_ccy = padded[col_map["currency"]].strip().upper()
            if len(cand_ccy) == 3 and cand_ccy.isalpha():
                ccy = cand_ccy
        elif detected_ccy:
            ccy = detected_ccy

        ext_ref = padded[col_map["reference"]].strip() if "reference" in col_map else None
        if "balance" in col_map and padded[col_map["balance"]].strip():
            bal_amt, bal_dir, _ = parse_decimal_amount(padded[col_map["balance"]].strip())
            if bal_amt is not None:
                last_balance = -bal_amt if bal_dir == "debit" else bal_amt

        parsed_rows.append(
            ParsedCandidateRow(
                row_index=offset_idx,
                raw_payload=raw_dict,
                parsed_date=parsed_date,
                parsed_amount=amount if amount is not None else Decimal("0.0000"),
                parsed_currency=ccy,
                direction=direction or "debit",
                raw_description=raw_desc or "(missing description)",
                external_ref=ext_ref or None,
                confidence=Decimal("0.9500") if not row_errors else Decimal("0.4000"),
                validation_errors=row_errors,
            )
        )

    if not parsed_rows:
        raise DomainValidationError("No transaction rows found in CSV.", error_code="CSV_NO_ROWS")

    return ParsedImportOutput(
        processor=f"csv_parser:{encoding}",
        rows=parsed_rows,
        stated_closing_balance=last_balance,
    )
