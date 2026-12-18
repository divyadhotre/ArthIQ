"""Modular PDF bank statement parser with automatic Tesseract OCR fallback for scanned PDFs."""

from __future__ import annotations

import io
import re
from decimal import Decimal

import pdfplumber
import pytesseract
from PIL import ImageOps

from app.core.exceptions import DomainValidationError
from app.services.ingestion.types import (
    ExtractedFieldRecord,
    ParsedCandidateRow,
    ParsedImportOutput,
)
from app.services.normalisation import parse_decimal_amount, parse_indian_date

# Matches common Indian bank statement text lines:
# e.g. "12/12/2026  UPI/DR/SWIGGY/450  450.00  DR  14,550.00"
# or   "12-Dec-2026  NEFT/SALARY  50,000.00 Cr"
STATEMENT_LINE_RE = re.compile(
    r"^\s*(?P<date>\d{2,4}[-/]\d{2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{2,4})"
    r"\s+(?P<desc>.+?)\s+"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?)\s*"
    r"(?P<drcr>CR|DR|Credit|Debit)?\s*"
    r"(?P<bal>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:CR|DR)?)?$",
    re.IGNORECASE,
)

CLOSING_BAL_RE = re.compile(
    r"(?:Closing\s+Balance|Available\s+Balance|Total\s+Balance)\s*[:\-]?\s*"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:CR|DR)?)",
    re.IGNORECASE,
)


def _configure_tesseract(tesseract_cmd: str) -> None:
    if tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
        return
    # Safe Windows default location check without modifying system PATH
    from pathlib import Path

    win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if win_default.is_file():
        pytesseract.pytesseract.tesseract_cmd = str(win_default)


def _extract_rows_from_lines(
    lines: list[str],
    *,
    default_currency: str,
    base_confidence: Decimal,
    start_row_index: int,
) -> tuple[list[ParsedCandidateRow], Decimal | None]:
    rows: list[ParsedCandidateRow] = []
    closing_bal: Decimal | None = None
    row_idx = start_row_index

    for raw_line in lines:
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line:
            continue

        bal_match = CLOSING_BAL_RE.search(line)
        if bal_match:
            bal_amt, bal_dir, _ = parse_decimal_amount(bal_match.group("amt"))
            if bal_amt is not None:
                closing_bal = -bal_amt if bal_dir == "debit" else bal_amt

        m = STATEMENT_LINE_RE.match(line)
        if not m:
            continue

        parsed_date = parse_indian_date(m.group("date"))
        raw_desc = m.group("desc").strip()
        amt, amt_dir, amt_ccy = parse_decimal_amount(m.group("amt"))
        drcr = (m.group("drcr") or "").upper()
        bal_raw = m.group("bal") or ""

        row_errors: list[str] = []
        if parsed_date is None:
            row_errors.append(f"Unparseable date: {m.group('date')!r}")
        if amt is None or amt <= Decimal("0"):
            row_errors.append(f"Invalid amount: {m.group('amt')!r}")

        direction = "debit"
        if drcr in ("CR", "CREDIT") or amt_dir == "credit":
            direction = "credit"
        elif drcr in ("DR", "DEBIT") or amt_dir == "debit":
            direction = "debit"
        elif re.search(r"\b(SALARY|NEFT/CR|UPI/CR|REFUND|DEPOSIT|INTEREST)\b", raw_desc, re.I):
            direction = "credit"

        if bal_raw.strip():
            bal_val, bdir, _ = parse_decimal_amount(bal_raw)
            if bal_val is not None:
                closing_bal = -bal_val if bdir == "debit" else bal_val

        rows.append(
            ParsedCandidateRow(
                row_index=row_idx,
                raw_payload={"raw_line": line},
                parsed_date=parsed_date,
                parsed_amount=amt if amt is not None else Decimal("0.0000"),
                parsed_currency=amt_ccy or default_currency,
                direction=direction,
                raw_description=raw_desc,
                confidence=base_confidence if not row_errors else Decimal("0.4500"),
                validation_errors=row_errors,
            )
        )
        row_idx += 1

    return rows, closing_bal


def _extract_rows_from_table(
    table: list[list[str | None]],
    *,
    default_currency: str,
    start_row_index: int,
) -> list[ParsedCandidateRow]:
    if not table or len(table) < 2:
        return []
    header = [str(c or "").strip().lower() for c in table[0]]
    date_col = next((i for i, h in enumerate(header) if "date" in h), None)
    desc_col = next(
        (
            i
            for i, h in enumerate(header)
            if any(k in h for k in ("narration", "description", "particular", "remark"))
        ),
        None,
    )
    debit_col = next(
        (i for i, h in enumerate(header) if any(k in h for k in ("debit", "withdraw"))), None
    )
    credit_col = next(
        (i for i, h in enumerate(header) if any(k in h for k in ("credit", "deposit"))), None
    )
    amt_col = next((i for i, h in enumerate(header) if "amount" in h), None)

    if (
        date_col is None
        or desc_col is None
        or (debit_col is None and credit_col is None and amt_col is None)
    ):
        return []

    rows: list[ParsedCandidateRow] = []
    idx = start_row_index
    for cells in table[1:]:
        clean_cells = [str(c or "").strip() for c in cells]
        if not any(clean_cells):
            continue
        pdate = parse_indian_date(clean_cells[date_col] if date_col < len(clean_cells) else "")
        desc = clean_cells[desc_col] if desc_col < len(clean_cells) else ""
        if not desc and pdate is None:
            continue

        amt: Decimal | None = None
        direction = "debit"
        ccy: str | None = None
        errors: list[str] = []

        if debit_col is not None or credit_col is not None:
            dr_raw = (
                clean_cells[debit_col]
                if debit_col is not None and debit_col < len(clean_cells)
                else ""
            )
            cr_raw = (
                clean_cells[credit_col]
                if credit_col is not None and credit_col < len(clean_cells)
                else ""
            )
            dr_amt, _, dr_ccy = parse_decimal_amount(dr_raw) if dr_raw else (None, None, None)
            cr_amt, _, cr_ccy = parse_decimal_amount(cr_raw) if cr_raw else (None, None, None)
            if dr_amt and dr_amt > Decimal("0"):
                amt, direction, ccy = dr_amt, "debit", dr_ccy
            elif cr_amt and cr_amt > Decimal("0"):
                amt, direction, ccy = cr_amt, "credit", cr_ccy
        elif amt_col is not None and amt_col < len(clean_cells):
            amt, adir, ccy = parse_decimal_amount(clean_cells[amt_col])
            direction = adir or "debit"

        if pdate is None:
            errors.append("Unparseable date in PDF table")
        if amt is None or amt <= Decimal("0"):
            errors.append("Missing valid amount in PDF table")

        rows.append(
            ParsedCandidateRow(
                row_index=idx,
                raw_payload={"table_row": clean_cells},
                parsed_date=pdate,
                parsed_amount=amt if amt is not None else Decimal("0.0000"),
                parsed_currency=ccy or default_currency,
                direction=direction,
                raw_description=desc or "(missing description)",
                confidence=Decimal("0.9000") if not errors else Decimal("0.4500"),
                validation_errors=errors,
            )
        )
        idx += 1
    return rows


def parse_pdf_statement(
    raw_bytes: bytes,
    *,
    default_currency: str = "INR",
    tesseract_cmd: str = "",
) -> ParsedImportOutput:
    """Extract transactions from text-based PDFs with OCR fallback for scanned pages."""
    _configure_tesseract(tesseract_cmd)
    all_rows: list[ParsedCandidateRow] = []
    warnings: list[str] = []
    closing_balance: Decimal | None = None
    used_ocr_fallback = False

    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            text = page.extract_text() or ""
            meaningful_chars = len(re.sub(r"\s+", "", text))
            page_rows: list[ParsedCandidateRow] = []

            if meaningful_chars >= 40:
                # Try structured tables first
                for table in page.extract_tables() or []:
                    table_rows = _extract_rows_from_table(
                        table,
                        default_currency=default_currency,
                        start_row_index=len(all_rows) + len(page_rows) + 1,
                    )
                    page_rows.extend(table_rows)

                # Fall back to regex line parsing on extracted page text
                if not page_rows:
                    line_rows, found_bal = _extract_rows_from_lines(
                        text.splitlines(),
                        default_currency=default_currency,
                        base_confidence=Decimal("0.8500"),
                        start_row_index=len(all_rows) + 1,
                    )
                    page_rows.extend(line_rows)
                    if found_bal is not None:
                        closing_balance = found_bal
                else:
                    for ln in text.splitlines():
                        bm = CLOSING_BAL_RE.search(ln)
                        if bm:
                            bval, bdir, _ = parse_decimal_amount(bm.group("amt"))
                            if bval is not None:
                                closing_balance = -bval if bdir == "debit" else bval
            else:
                # Scanned page -> render and run Tesseract OCR fallback
                used_ocr_fallback = True
                try:
                    rendered = page.to_image(resolution=220).original
                    gray = ImageOps.grayscale(rendered)
                    ocr_text = pytesseract.image_to_string(gray, lang="eng")
                    ocr_rows, found_bal = _extract_rows_from_lines(
                        ocr_text.splitlines(),
                        default_currency=default_currency,
                        base_confidence=Decimal("0.6800"),
                        start_row_index=len(all_rows) + 1,
                    )
                    page_rows.extend(ocr_rows)
                    if found_bal is not None:
                        closing_balance = found_bal
                except Exception as exc:
                    warnings.append(f"OCR fallback failed on page {page_num}: {exc}")

            all_rows.extend(page_rows)

    if not all_rows:
        raise DomainValidationError(
            "No structured statement transactions could be extracted from this PDF. "
            "If this bank format is unsupported, export CSV from your bank portal.",
            error_code="PDF_NO_TRANSACTIONS_EXTRACTED",
        )

    processor = "pdf_ocr_fallback" if used_ocr_fallback else "pdfplumber_text"
    fields = [
        ExtractedFieldRecord(
            field_name="processor_mode",
            field_value=processor,
            confidence=Decimal("0.7000") if used_ocr_fallback else Decimal("0.9200"),
        )
    ]
    if closing_balance is not None:
        fields.append(
            ExtractedFieldRecord(
                field_name="stated_closing_balance",
                field_value=str(closing_balance),
                confidence=Decimal("0.8500"),
            )
        )

    return ParsedImportOutput(
        processor=processor,
        rows=all_rows,
        extracted_fields=fields,
        stated_closing_balance=closing_balance,
        warnings=warnings,
    )
