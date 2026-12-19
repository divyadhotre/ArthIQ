"""Modular PDF bank statement parser with text-table, line, and Tesseract OCR extraction."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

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

# Matches leading transaction date on Indian bank statement lines (ISO, DD/MM/YYYY, DD-Mon-YYYY)
LEADING_DATE_RE = re.compile(
    r"^\s*(?P<date>\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|"
    r"\d{1,2}[-\s/][A-Za-z]{3,9},?[-\s/]\d{2,4})\b(?P<rest>.*)$"
)

SECOND_DATE_PREFIX_RE = re.compile(
    r"^\s*(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|"
    r"\d{1,2}[-\s/][A-Za-z]{3,9},?[-\s/]\d{2,4})\s+(?P<rest>.+)$"
)

AMOUNT_TOKEN_RE = re.compile(
    r"(?P<tok>(?:₹|INR|Rs\.?\s*)?\(?-?\d[\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:CR|DR))?)(?=\s|$)",
    re.IGNORECASE,
)

CLOSING_BAL_RE = re.compile(
    r"(?:Closing\s+Balance|Available\s+Balance|Total\s+Balance|Bal\s+c/f)\s*[:\-]?\s*"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:CR|DR)?)",
    re.IGNORECASE,
)

SUMMARY_NOISE_RE = re.compile(
    r"^\s*(?:Page\s+\d+|Statement\s+of\s+Account|Account\s+(?:No|Number|Name)|"
    r"Opening\s+Balance|Closing\s+Balance|Brought\s+Forward|Carried\s+Forward|"
    r"Total\s+(?:Debits|Credits|Withdrawal|Deposit)|Generated\s+on|IFSC|MICR|Branch)\b",
    re.IGNORECASE,
)

CREDIT_DESC_HINTS = re.compile(
    r"\b(SALARY|NEFT/CR|IMPS/CR|UPI/CR|BY\s+TRANSFER|CR\s+TRANSFER|REFUND|CASHBACK|"
    r"REVERSAL\s+CR|DEPOSIT|INTEREST\s+CREDIT|DIVIDEND|STIPEND)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class TableColumnMap:
    date_col: int
    desc_col: int
    debit_col: int | None
    credit_col: int | None
    amt_col: int | None
    type_col: int | None
    bal_col: int | None


def _configure_tesseract(tesseract_cmd: str) -> None:
    if tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
        return
    win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if win_default.is_file():
        pytesseract.pytesseract.tesseract_cmd = str(win_default)


def _infer_direction_from_balance(
    amt: Decimal,
    prev_bal: Decimal | None,
    new_bal: Decimal | None,
) -> str | None:
    """Use consecutive running balance difference to determine debit vs credit safely."""
    if prev_bal is None or new_bal is None:
        return None
    tol = Decimal("0.05")
    if abs((prev_bal + amt) - new_bal) <= tol:
        return "credit"
    if abs((prev_bal - amt) - new_bal) <= tol:
        return "debit"
    return None


def _extract_rows_from_lines(
    lines: list[str],
    *,
    default_currency: str,
    base_confidence: Decimal,
    start_row_index: int,
    initial_balance: Decimal | None = None,
) -> tuple[list[ParsedCandidateRow], Decimal | None]:
    rows: list[ParsedCandidateRow] = []
    closing_bal: Decimal | None = initial_balance
    prev_bal: Decimal | None = initial_balance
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

        if SUMMARY_NOISE_RE.match(line):
            continue

        dm = LEADING_DATE_RE.match(line)
        if not dm:
            # Join wrapped narration continuation onto the previous row before next date
            if rows and not re.match(r"^[\d,.\s]+$", line) and len(line) >= 3:
                prev = rows[-1]
                rows[-1] = ParsedCandidateRow(
                    row_index=prev.row_index,
                    raw_payload={**prev.raw_payload, "continued": True},
                    parsed_date=prev.parsed_date,
                    parsed_amount=prev.parsed_amount,
                    parsed_currency=prev.parsed_currency,
                    direction=prev.direction,
                    raw_description=f"{prev.raw_description} {line}"[:300],
                    external_ref=prev.external_ref,
                    confidence=prev.confidence,
                    validation_errors=prev.validation_errors,
                )
            continue

        parsed_date = parse_indian_date(dm.group("date"))
        rest = dm.group("rest").strip()
        # Strip optional second Value Date column immediately after Txn Date
        val_date_m = SECOND_DATE_PREFIX_RE.match(rest)
        if val_date_m:
            rest = val_date_m.group("rest").strip()

        # Find monetary tokens near the end of the line (1..3 numbers: Withdrawal/Deposit/Balance)
        tokens = list(AMOUNT_TOKEN_RE.finditer(rest))
        parsed_tokens: list[tuple[re.Match[str], Decimal, str | None, str | None]] = []
        for tok_m in tokens:
            raw_tok = tok_m.group("tok").strip()
            # Ignore long pure integers like 12-digit UTRs without decimals unless small
            clean_digits = re.sub(r"[^\d.]", "", raw_tok)
            if "." not in clean_digits and len(clean_digits) >= 8:
                continue
            val, tdir, tccy = parse_decimal_amount(raw_tok)
            if val is not None:
                parsed_tokens.append((tok_m, val, tdir, tccy))

        if parsed_date is None or not parsed_tokens:
            continue

        # Take up to the last 3 trailing monetary tokens for amount + running balance
        tail_tokens = parsed_tokens[-3:]
        first_tok_start = tail_tokens[0][0].start()
        raw_desc = rest[:first_tok_start].strip(" -|:")
        if not raw_desc:
            raw_desc = "(statement entry)"

        amt: Decimal | None = None
        amt_dir: str | None = None
        amt_ccy: str | None = None
        row_balance: Decimal | None = None

        if len(tail_tokens) == 1:
            _, amt, amt_dir, amt_ccy = tail_tokens[0]
        elif len(tail_tokens) == 2:
            (_, v1, d1, c1), (_, v2, d2, _c2) = tail_tokens
            amt, amt_dir, amt_ccy = v1, d1, c1
            row_balance = -v2 if d2 == "debit" else v2
        else:
            # 3 trailing numbers -> Debit / Credit / Balance (one of debit/credit is typically 0.00)
            (_, v1, d1, c1), (_, v2, d2, c2), (_, v3, d3, _c3) = tail_tokens
            row_balance = -v3 if d3 == "debit" else v3
            if v1 > Decimal("0") and v2 == Decimal("0"):
                amt, amt_dir, amt_ccy = v1, "debit", c1
            elif v2 > Decimal("0") and v1 == Decimal("0"):
                amt, amt_dir, amt_ccy = v2, "credit", c2
            else:
                # Non-zero pair -> infer active amount column from running balance continuity
                inferred_v2 = _infer_direction_from_balance(v2, prev_bal, row_balance)
                inferred_v1 = _infer_direction_from_balance(v1, prev_bal, row_balance)
                if inferred_v2 is not None:
                    amt, amt_dir, amt_ccy = v2, inferred_v2, c2
                elif inferred_v1 is not None:
                    amt, amt_dir, amt_ccy = v1, inferred_v1, c1
                else:
                    amt, amt_dir, amt_ccy = v2, d2, c2

        row_errors: list[str] = []
        if amt is None or amt <= Decimal("0"):
            row_errors.append("Invalid or zero transaction amount in PDF line")

        direction = amt_dir
        if direction is None and amt is not None:
            direction = _infer_direction_from_balance(amt, prev_bal, row_balance)
        if direction is None:
            if re.search(r"\bCR\b", raw_desc, re.IGNORECASE) or CREDIT_DESC_HINTS.search(raw_desc):
                direction = "credit"
            else:
                direction = "debit"

        if row_balance is not None:
            prev_bal = row_balance
            closing_bal = row_balance

        rows.append(
            ParsedCandidateRow(
                row_index=row_idx,
                raw_payload={"raw_line": line},
                parsed_date=parsed_date,
                parsed_amount=amt if amt is not None else Decimal("0.0000"),
                parsed_currency=amt_ccy or default_currency,
                direction=direction,
                raw_description=raw_desc[:300],
                confidence=base_confidence if not row_errors else Decimal("0.4500"),
                validation_errors=row_errors,
            )
        )
        row_idx += 1

    return rows, closing_bal


def _detect_table_header(header_cells: list[str | None]) -> TableColumnMap | None:
    header = [re.sub(r"\s+", " ", str(c or "")).strip().lower() for c in header_cells]
    date_col = next(
        (
            i
            for i, h in enumerate(header)
            if any(k in h for k in ("txn date", "trans date", "date", "posted"))
        ),
        None,
    )
    desc_col = next(
        (
            i
            for i, h in enumerate(header)
            if any(k in h for k in ("narration", "description", "particular", "remark", "detail"))
        ),
        None,
    )
    debit_col = next(
        (i for i, h in enumerate(header) if any(k in h for k in ("debit", "withdraw", "dr"))),
        None,
    )
    credit_col = next(
        (i for i, h in enumerate(header) if any(k in h for k in ("credit", "deposit", "cr"))),
        None,
    )
    amt_col = next((i for i, h in enumerate(header) if "amount" in h or h == "amt"), None)
    type_col = next(
        (i for i, h in enumerate(header) if h in ("type", "dr/cr", "cr/dr", "txn type")),
        None,
    )
    bal_col = next((i for i, h in enumerate(header) if "bal" in h), None)

    # Disambiguate when column header is literally "Dr/Cr" matching both debit and credit above
    if debit_col is not None and debit_col == credit_col:
        type_col = debit_col
        debit_col = None
        credit_col = None

    if (
        date_col is None
        or desc_col is None
        or (debit_col is None and credit_col is None and amt_col is None)
    ):
        return None
    return TableColumnMap(
        date_col=date_col,
        desc_col=desc_col,
        debit_col=debit_col,
        credit_col=credit_col,
        amt_col=amt_col,
        type_col=type_col,
        bal_col=bal_col,
    )


def _extract_rows_from_table(
    table: list[list[str | None]],
    *,
    default_currency: str,
    start_row_index: int,
    inherited_map: TableColumnMap | None = None,
    initial_balance: Decimal | None = None,
) -> tuple[list[ParsedCandidateRow], TableColumnMap | None, Decimal | None]:
    if not table:
        return [], inherited_map, initial_balance

    col_map: TableColumnMap | None = None
    data_start = 0
    for r_i, candidate_hdr in enumerate(table[:3]):
        detected = _detect_table_header(candidate_hdr)
        if detected is not None:
            col_map = detected
            data_start = r_i + 1
            break

    if col_map is None:
        if inherited_map is None:
            return [], None, initial_balance
        col_map = inherited_map
        data_start = 0

    rows: list[ParsedCandidateRow] = []
    idx = start_row_index
    prev_bal = initial_balance

    for cells in table[data_start:]:
        clean_cells = [re.sub(r"\s+", " ", str(c or "")).strip() for c in cells]
        if not any(clean_cells):
            continue
        # Skip repeated headers on multi-page tables
        if _detect_table_header(cells) is not None:
            continue

        raw_date = clean_cells[col_map.date_col] if col_map.date_col < len(clean_cells) else ""
        desc = clean_cells[col_map.desc_col] if col_map.desc_col < len(clean_cells) else ""
        if SUMMARY_NOISE_RE.match(desc) or SUMMARY_NOISE_RE.match(raw_date):
            continue

        pdate = parse_indian_date(raw_date)
        if pdate is None and not raw_date:
            # Handle multi-line wrapped description row inside pdfplumber table cells
            if rows and desc:
                prev = rows[-1]
                rows[-1] = ParsedCandidateRow(
                    row_index=prev.row_index,
                    raw_payload={**prev.raw_payload, "table_continued": True},
                    parsed_date=prev.parsed_date,
                    parsed_amount=prev.parsed_amount,
                    parsed_currency=prev.parsed_currency,
                    direction=prev.direction,
                    raw_description=f"{prev.raw_description} {desc}"[:300],
                    external_ref=prev.external_ref,
                    confidence=prev.confidence,
                    validation_errors=prev.validation_errors,
                )
            continue

        amt: Decimal | None = None
        direction: str | None = None
        ccy: str | None = None
        errors: list[str] = []

        if col_map.debit_col is not None or col_map.credit_col is not None:
            dr_raw = (
                clean_cells[col_map.debit_col]
                if col_map.debit_col is not None and col_map.debit_col < len(clean_cells)
                else ""
            )
            cr_raw = (
                clean_cells[col_map.credit_col]
                if col_map.credit_col is not None and col_map.credit_col < len(clean_cells)
                else ""
            )
            dr_amt, _, dr_ccy = parse_decimal_amount(dr_raw) if dr_raw else (None, None, None)
            cr_amt, _, cr_ccy = parse_decimal_amount(cr_raw) if cr_raw else (None, None, None)
            if dr_amt is not None and dr_amt > Decimal("0"):
                amt, direction, ccy = dr_amt, "debit", dr_ccy
            elif cr_amt is not None and cr_amt > Decimal("0"):
                amt, direction, ccy = cr_amt, "credit", cr_ccy
        elif col_map.amt_col is not None and col_map.amt_col < len(clean_cells):
            amt, adir, ccy = parse_decimal_amount(clean_cells[col_map.amt_col])
            direction = adir

        if col_map.type_col is not None and col_map.type_col < len(clean_cells):
            t_raw = clean_cells[col_map.type_col].upper()
            if t_raw in ("CR", "CREDIT", "C"):
                direction = "credit"
            elif t_raw in ("DR", "DEBIT", "D"):
                direction = "debit"

        row_bal: Decimal | None = None
        if col_map.bal_col is not None and col_map.bal_col < len(clean_cells):
            bval, bdir, _ = parse_decimal_amount(clean_cells[col_map.bal_col])
            if bval is not None:
                row_bal = -bval if bdir == "debit" else bval

        if direction is None and amt is not None:
            direction = _infer_direction_from_balance(amt, prev_bal, row_bal)
        if direction is None:
            direction = "credit" if CREDIT_DESC_HINTS.search(desc) else "debit"
        if row_bal is not None:
            prev_bal = row_bal

        if pdate is None:
            errors.append(f"Unparseable date in PDF table: {raw_date!r}")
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
    return rows, col_map, prev_bal


def parse_pdf_statement(
    raw_bytes: bytes,
    *,
    default_currency: str = "INR",
    tesseract_cmd: str = "",
) -> ParsedImportOutput:
    """Extract transactions from ruled, borderless, text-based, or scanned PDFs safely."""
    _configure_tesseract(tesseract_cmd)
    all_rows: list[ParsedCandidateRow] = []
    warnings: list[str] = []
    closing_balance: Decimal | None = None
    running_balance: Decimal | None = None
    inherited_table_map: TableColumnMap | None = None
    used_ocr_fallback = False
    diagnostics_notes: list[str] = []

    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            text = page.extract_text(layout=True) or page.extract_text() or ""
            meaningful_chars = len(re.sub(r"\s+", "", text))
            page_rows: list[ParsedCandidateRow] = []

            if meaningful_chars >= 40:
                # 1. Ruled tables
                tables = page.extract_tables() or []
                # 2. Borderless text-aligned tables fallback
                if not tables:
                    tables = (
                        page.extract_tables(
                            table_settings={
                                "vertical_strategy": "text",
                                "horizontal_strategy": "text",
                                "intersection_tolerance": 8,
                            }
                        )
                        or []
                    )

                for table in tables:
                    t_rows, inherited_table_map, running_balance = _extract_rows_from_table(
                        table,
                        default_currency=default_currency,
                        start_row_index=len(all_rows) + len(page_rows) + 1,
                        inherited_map=inherited_table_map,
                        initial_balance=running_balance,
                    )
                    page_rows.extend(t_rows)

                # 3. Line-based statement parser fallback
                if not page_rows:
                    line_rows, found_bal = _extract_rows_from_lines(
                        text.splitlines(),
                        default_currency=default_currency,
                        base_confidence=Decimal("0.8500"),
                        start_row_index=len(all_rows) + 1,
                        initial_balance=running_balance,
                    )
                    page_rows.extend(line_rows)
                    if found_bal is not None:
                        running_balance = found_bal
                        closing_balance = found_bal
                else:
                    if running_balance is not None:
                        closing_balance = running_balance
                    for ln in text.splitlines():
                        bm = CLOSING_BAL_RE.search(ln)
                        if bm:
                            bval, bdir, _ = parse_decimal_amount(bm.group("amt"))
                            if bval is not None:
                                closing_balance = -bval if bdir == "debit" else bval

            # 4. OCR fallback if scanned OR text/tables extracted zero candidate rows
            if not page_rows:
                used_ocr_fallback = True
                try:
                    rendered = page.to_image(resolution=240).original
                    gray = ImageOps.autocontrast(ImageOps.grayscale(rendered), cutoff=1)
                    ocr_text = pytesseract.image_to_string(gray, lang="eng")
                    ocr_rows, found_bal = _extract_rows_from_lines(
                        ocr_text.splitlines(),
                        default_currency=default_currency,
                        base_confidence=Decimal("0.6800"),
                        start_row_index=len(all_rows) + 1,
                        initial_balance=running_balance,
                    )
                    page_rows.extend(ocr_rows)
                    if found_bal is not None:
                        running_balance = found_bal
                        closing_balance = found_bal
                    if not ocr_rows:
                        diagnostics_notes.append(
                            f"Page {page_num}: text={meaningful_chars} chars, "
                            "OCR yielded 0 structured lines"
                        )
                except Exception as exc:
                    warnings.append(f"OCR fallback failed on page {page_num}: {exc}")
                    diagnostics_notes.append(
                        f"Page {page_num}: text={meaningful_chars} chars, OCR error ({exc})"
                    )

            all_rows.extend(page_rows)

    if not all_rows:
        diag = f" Details: {'; '.join(diagnostics_notes[:3])}." if diagnostics_notes else ""
        raise DomainValidationError(
            "No structured statement transactions could be extracted from this PDF. "
            "Ensure the PDF contains dated statement rows with amounts "
            f"(or export CSV from your bank portal).{diag}",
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
