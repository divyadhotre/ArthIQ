"""Modular PDF bank statement parser with table, spatial XY-column, line, and OCR extraction."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

import pdfplumber
import pytesseract
from PIL import ImageFilter, ImageOps

from app.core.exceptions import DomainValidationError
from app.services.ingestion.types import (
    ExtractedFieldRecord,
    ParsedCandidateRow,
    ParsedImportOutput,
)
from app.services.normalisation import parse_decimal_amount, parse_indian_date

_DATE_CORE = (
    r"\d{4}[-/]\d{2}[-/]\d{2}"
    r"|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}"
    r"|\d{1,2}[-\s/][A-Za-z]{3,9},?(?:[-\s/']|\s+)\d{2,4}"
    r"|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4}"
)

# Optional serial number / pipe prefix followed by leading transaction date and optional timestamp
LEADING_DATE_RE = re.compile(
    rf"^\s*(?:\d{{1,4}}[.)]\s+|[|•]\s*)?(?P<date>{_DATE_CORE})"
    rf"(?:\s+\d{{1,2}}:\d{{2}}(?::\d{{2}})?(?:\s*(?:AM|PM))?)?\b(?P<rest>.*)$",
    re.IGNORECASE,
)

SECOND_DATE_PREFIX_RE = re.compile(
    rf"^\s*(?:{_DATE_CORE})\s+(?P<rest>.+)$",
    re.IGNORECASE,
)

AMOUNT_TOKEN_RE = re.compile(
    r"(?P<tok>(?:[+-]\s*)?(?:(?:₹|INR|Rs\.?)\s*)?"
    r"\(?\d[\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:CR|DR))?)(?=[\s|,;]|$)",
    re.IGNORECASE,
)

OPENING_BAL_RE = re.compile(
    r"(?:Opening\s+Balance|Balance\s+B/F|Brought\s+Forward|Opening\s+Bal)\s*[:\-]?\s*"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?-?[\d,]+(?:\.\d{1,2})?\s*(?:CR|DR)?)",
    re.IGNORECASE,
)

CLOSING_BAL_RE = re.compile(
    r"(?:Closing\s+Balance|Available\s+Balance|Total\s+Balance|Bal\s+c/f|Ending\s+Balance)"
    r"\s*[:\-]?\s*(?P<amt>(?:₹|INR|Rs\.?\s*)?-?[\d,]+(?:\.\d{1,2})?\s*(?:CR|DR)?)",
    re.IGNORECASE,
)

SUMMARY_NOISE_RE = re.compile(
    r"^\s*(?:Page\s+\d+|Statement\s+of\s+Account|Account\s+(?:No|Number|Name|Holder|Type)|"
    r"Opening\s+Balance|Closing\s+Balance|Brought\s+Forward|Carried\s+Forward|Balance\s+B/F|"
    r"Total\s+(?:Debits|Credits|Withdrawal|Deposit)|Generated\s+on|IFSC|MICR|Branch|"
    r"Customer\s+ID|Period\s*:)\b",
    re.IGNORECASE,
)

CREDIT_DESC_HINTS = re.compile(
    r"\b(SALARY|NEFT/CR|IMPS/CR|UPI/CR|BY\s+TRANSFER|CR\s+TRANSFER|REFUND|CASHBACK|"
    r"REVERSAL\s+CR|DEPOSIT|INTEREST\s+CREDIT|DIVIDEND|STIPEND|CREDIT)\b",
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


@dataclass(frozen=True)
class SpatialColumnSpec:
    col_map: TableColumnMap
    boundaries: tuple[tuple[float, float], ...]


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


def _is_likely_money_token(raw_tok: str, *, has_decimal_sibling: bool) -> bool:
    """Filter integer UTRs, cheque numbers, and short codes when money decimals exist."""
    cleaned = raw_tok.strip()
    upper = cleaned.upper()
    has_currency_or_dir = any(
        mark in upper for mark in ("₹", "INR", "RS", "CR", "DR", "+", "-", "(")
    )
    if has_currency_or_dir or "." in cleaned:
        return True
    digits_only = re.sub(r"[^\d]", "", cleaned)
    if not digits_only:
        return False
    # Cheque numbers / UTRs / reference integers (>= 5 digits) without decimals
    return not (len(digits_only) >= 5 and (has_decimal_sibling or len(digits_only) >= 6))


def _extract_money_tokens(
    segment: str,
) -> list[tuple[re.Match[str], Decimal, str | None, str | None]]:
    """Extract plausible monetary tokens from a line fragment."""
    matches = list(AMOUNT_TOKEN_RE.finditer(segment))
    has_decimal_sibling = any("." in m.group("tok") for m in matches)
    parsed_tokens: list[tuple[re.Match[str], Decimal, str | None, str | None]] = []
    for tok_m in matches:
        raw_tok = tok_m.group("tok").strip()
        if not _is_likely_money_token(raw_tok, has_decimal_sibling=has_decimal_sibling):
            continue
        val, tdir, tccy = parse_decimal_amount(raw_tok)
        if val is not None:
            parsed_tokens.append((tok_m, val, tdir, tccy))
    return parsed_tokens


def _preprocess_split_lines(lines: list[str]) -> list[str]:
    """Merge lines when a date stands alone followed by narration + amount on adjacent lines."""
    merged: list[str] = []
    n = len(lines)
    i = 0
    while i < n:
        cur = re.sub(r"\s+", " ", lines[i] or "").strip()
        if not cur:
            i += 1
            continue
        dm = LEADING_DATE_RE.match(cur)
        if dm and not _extract_money_tokens(dm.group("rest")):
            # Peek up to 2 subsequent lines (before next date) to capture split narration + amount
            combined = cur
            consumed = 0
            for j in range(1, 3):
                if i + j >= n:
                    break
                nxt = re.sub(r"\s+", " ", lines[i + j] or "").strip()
                if not nxt or LEADING_DATE_RE.match(nxt) or SUMMARY_NOISE_RE.match(nxt):
                    break
                combined = f"{combined} {nxt}"
                consumed += 1
                if _extract_money_tokens(nxt):
                    break
            merged.append(combined)
            i += 1 + consumed
            continue
        merged.append(cur)
        i += 1
    return merged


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

    prepared_lines = _preprocess_split_lines(lines)

    for line in prepared_lines:
        open_match = OPENING_BAL_RE.search(line)
        if open_match:
            ob_amt, ob_dir, _ = parse_decimal_amount(open_match.group("amt"))
            if ob_amt is not None:
                prev_bal = -ob_amt if ob_dir == "debit" else ob_amt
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
            if rows and not re.match(r"^[\d,.\s|-]+$", line) and len(line) >= 3:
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

        # Skip dated Opening/Closing balance summary rows while recording balance anchor
        if re.search(r"\b(?:opening|closing)\s+balance\b|\bb/f\b|\bc/f\b", rest, re.IGNORECASE):
            tokens = _extract_money_tokens(rest)
            if tokens:
                _, bval, bdir, _ = tokens[-1]
                signed_b = -bval if bdir == "debit" else bval
                if "opening" in rest.lower() or "b/f" in rest.lower():
                    prev_bal = signed_b
                else:
                    closing_bal = signed_b
            continue

        parsed_tokens = _extract_money_tokens(rest)
        if parsed_date is None or not parsed_tokens:
            continue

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
            (_, v1, d1, c1), (_, v2, d2, c2), (_, v3, d3, _c3) = tail_tokens
            row_balance = -v3 if d3 == "debit" else v3
            if v1 > Decimal("0") and v2 == Decimal("0"):
                amt, amt_dir, amt_ccy = v1, "debit", c1
            elif v2 > Decimal("0") and v1 == Decimal("0"):
                amt, amt_dir, amt_ccy = v2, "credit", c2
            else:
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


def _header_matches_debit(h: str) -> bool:
    if any(k in h for k in ("debit", "withdraw", "paid out", "money out", "outflow", "(dr)")):
        return True
    return bool(re.search(r"\bdr\b", h))


def _header_matches_credit(h: str) -> bool:
    if any(k in h for k in ("credit", "deposit", "paid in", "money in", "inflow", "(cr)")):
        return True
    return bool(re.search(r"\bcr\b", h))


def _detect_table_header(header_cells: list[str | None]) -> TableColumnMap | None:
    header = [re.sub(r"\s+", " ", str(c or "")).strip().lower() for c in header_cells]
    date_col = next(
        (
            i
            for i, h in enumerate(header)
            if any(k in h for k in ("txn date", "trans date", "post date", "date", "posted"))
            or h == "dt"
        ),
        None,
    )
    desc_col = next(
        (
            i
            for i, h in enumerate(header)
            if any(
                k in h
                for k in (
                    "narration",
                    "description",
                    "particular",
                    "remark",
                    "detail",
                    "memo",
                    "payee",
                    "merchant",
                    "activity",
                    "transaction",
                )
            )
        ),
        None,
    )
    # Never let date_col act as desc_col when header says "Transaction Date"
    if desc_col == date_col:
        desc_col = next(
            (
                i
                for i, h in enumerate(header)
                if i != date_col
                and any(
                    k in h
                    for k in (
                        "narration",
                        "description",
                        "particular",
                        "remark",
                        "detail",
                        "memo",
                        "payee",
                        "merchant",
                        "activity",
                    )
                )
            ),
            None,
        )

    debit_col = next(
        (
            i
            for i, h in enumerate(header)
            if i not in (date_col, desc_col) and _header_matches_debit(h)
        ),
        None,
    )
    credit_col = next(
        (
            i
            for i, h in enumerate(header)
            if i not in (date_col, desc_col) and _header_matches_credit(h)
        ),
        None,
    )
    amt_col = next(
        (
            i
            for i, h in enumerate(header)
            if i not in (date_col, desc_col) and ("amount" in h or bool(re.search(r"\bamt\b", h)))
        ),
        None,
    )
    type_col = next(
        (i for i, h in enumerate(header) if h in ("type", "dr/cr", "cr/dr", "txn type", "d/c")),
        None,
    )
    bal_col = next(
        (
            i
            for i, h in enumerate(header)
            if i not in (date_col, desc_col) and ("balance" in h or bool(re.search(r"\bbal\b", h)))
        ),
        None,
    )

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
    for r_i, candidate_hdr in enumerate(table[:5]):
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
        if _detect_table_header(cells) is not None:
            continue

        raw_date = clean_cells[col_map.date_col] if col_map.date_col < len(clean_cells) else ""
        desc = clean_cells[col_map.desc_col] if col_map.desc_col < len(clean_cells) else ""
        if SUMMARY_NOISE_RE.match(desc) or SUMMARY_NOISE_RE.match(raw_date):
            continue

        pdate = parse_indian_date(raw_date)
        if pdate is None and not raw_date:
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

        # Dated Opening/Closing balance rows update anchor without creating fake ledger entry
        if (
            amt is None
            and row_bal is not None
            and re.search(r"opening|closing|b/f|c/f|balance", desc, re.IGNORECASE)
        ):
            prev_bal = row_bal
            continue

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


def _cluster_words_by_y(
    words: list[dict[str, Any]], tolerance: float = 4.0
) -> list[list[dict[str, Any]]]:
    """Group page words into visual horizontal rows using vertical coordinate clustering."""
    if not words:
        return []
    ordered = sorted(words, key=lambda w: (float(w["top"]), float(w["x0"])))
    bands: list[list[dict[str, Any]]] = []
    cur_band: list[dict[str, Any]] = [ordered[0]]
    cur_top = float(ordered[0]["top"])

    for w in ordered[1:]:
        w_top = float(w["top"])
        if abs(w_top - cur_top) <= tolerance:
            cur_band.append(w)
        else:
            bands.append(sorted(cur_band, key=lambda item: float(item["x0"])))
            cur_band = [w]
            cur_top = w_top
    bands.append(sorted(cur_band, key=lambda item: float(item["x0"])))
    return bands


def _group_band_phrases(
    band: list[dict[str, Any]], gap_threshold: float = 11.0
) -> list[dict[str, Any]]:
    """Merge horizontally adjacent words inside a row band into column phrases."""
    if not band:
        return []
    phrases: list[dict[str, Any]] = []
    cur_text = str(band[0]["text"])
    cur_x0 = float(band[0]["x0"])
    cur_x1 = float(band[0]["x1"])

    for w in band[1:]:
        wx0 = float(w["x0"])
        wx1 = float(w["x1"])
        if wx0 - cur_x1 <= gap_threshold:
            cur_text = f"{cur_text} {w['text']}"
            cur_x1 = max(cur_x1, wx1)
        else:
            phrases.append(
                {"text": cur_text, "x0": cur_x0, "x1": cur_x1, "xc": (cur_x0 + cur_x1) / 2.0}
            )
            cur_text = str(w["text"])
            cur_x0 = wx0
            cur_x1 = wx1
    phrases.append({"text": cur_text, "x0": cur_x0, "x1": cur_x1, "xc": (cur_x0 + cur_x1) / 2.0})
    return phrases


def _extract_rows_from_word_columns(
    page: pdfplumber.page.Page,
    *,
    default_currency: str,
    start_row_index: int,
    inherited_spatial: SpatialColumnSpec | None = None,
    initial_balance: Decimal | None = None,
) -> tuple[list[ParsedCandidateRow], SpatialColumnSpec | None, Decimal | None]:
    """Recover borderless/irregular PDF tables via XY word bounding-box column assignment."""
    words = page.extract_words(keep_blank_chars=False, y_tolerance=3) or []
    bands = _cluster_words_by_y(words, tolerance=4.0)
    if not bands:
        return [], inherited_spatial, initial_balance

    spatial = inherited_spatial
    data_start_band = 0
    for idx_b, band in enumerate(bands[:18]):
        phrases = _group_band_phrases(band, gap_threshold=9.0)
        hdr_texts: list[str | None] = [str(p["text"]) for p in phrases]
        detected = _detect_table_header(hdr_texts)
        if detected is not None and len(phrases) >= 3:
            sorted_p = phrases
            bounds: list[tuple[float, float]] = []
            for p_i, p in enumerate(sorted_p):
                left = 0.0 if p_i == 0 else (float(sorted_p[p_i - 1]["x1"]) + float(p["x0"])) / 2.0
                right = (
                    10000.0
                    if p_i == len(sorted_p) - 1
                    else (float(p["x1"]) + float(sorted_p[p_i + 1]["x0"])) / 2.0
                )
                bounds.append((left, right))
            spatial = SpatialColumnSpec(col_map=detected, boundaries=tuple(bounds))
            data_start_band = idx_b + 1
            break

    if spatial is None:
        return [], None, initial_balance

    synthetic_table: list[list[str | None]] = []
    num_cols = len(spatial.boundaries)
    for band in bands[data_start_band:]:
        row_cells = [""] * num_cols
        for w in band:
            xc = (float(w["x0"]) + float(w["x1"])) / 2.0
            assigned = 0
            for c_i, (left, right) in enumerate(spatial.boundaries):
                if left <= xc <= right:
                    assigned = c_i
                    break
            row_cells[assigned] = f"{row_cells[assigned]} {w['text']}".strip()
        synthetic_table.append([c if c else None for c in row_cells])

    rows, _col_map, final_bal = _extract_rows_from_table(
        synthetic_table,
        default_currency=default_currency,
        start_row_index=start_row_index,
        inherited_map=spatial.col_map,
        initial_balance=initial_balance,
    )
    return rows, spatial, final_bal


def _has_valid_rows(rows: list[ParsedCandidateRow]) -> bool:
    return any(
        r.parsed_date is not None and r.parsed_amount > Decimal("0") and not r.validation_errors
        for r in rows
    )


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
    inherited_spatial: SpatialColumnSpec | None = None
    used_ocr_fallback = False
    diagnostics_notes: list[str] = []

    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            layout_text = page.extract_text(layout=True) or ""
            raw_text = page.extract_text() or ""
            text = layout_text if len(layout_text.strip()) >= len(raw_text.strip()) else raw_text
            meaningful_chars = len(re.sub(r"\s+", "", text))
            page_rows: list[ParsedCandidateRow] = []

            if meaningful_chars >= 30:
                # 1. Ruled tables
                tables = page.extract_tables() or []
                for table in tables:
                    t_rows, cand_map, cand_bal = _extract_rows_from_table(
                        table,
                        default_currency=default_currency,
                        start_row_index=len(all_rows) + len(page_rows) + 1,
                        inherited_map=inherited_table_map,
                        initial_balance=running_balance,
                    )
                    if _has_valid_rows(t_rows):
                        inherited_table_map = cand_map
                        running_balance = cand_bal
                        page_rows.extend(t_rows)

                # 2. Borderless text-aligned tables
                if not _has_valid_rows(page_rows):
                    page_rows = []
                    borderless_tables = (
                        page.extract_tables(
                            table_settings={
                                "vertical_strategy": "text",
                                "horizontal_strategy": "text",
                                "intersection_tolerance": 8,
                            }
                        )
                        or []
                    )
                    for table in borderless_tables:
                        t_rows, cand_map, cand_bal = _extract_rows_from_table(
                            table,
                            default_currency=default_currency,
                            start_row_index=len(all_rows) + len(page_rows) + 1,
                            inherited_map=inherited_table_map,
                            initial_balance=running_balance,
                        )
                        if _has_valid_rows(t_rows):
                            inherited_table_map = cand_map
                            running_balance = cand_bal
                            page_rows.extend(t_rows)

                # 3. Spatial XY word-coordinate column recovery
                if not _has_valid_rows(page_rows):
                    page_rows = []
                    sp_rows, cand_spatial, cand_bal = _extract_rows_from_word_columns(
                        page,
                        default_currency=default_currency,
                        start_row_index=len(all_rows) + 1,
                        inherited_spatial=inherited_spatial,
                        initial_balance=running_balance,
                    )
                    if _has_valid_rows(sp_rows):
                        inherited_spatial = cand_spatial
                        running_balance = cand_bal
                        page_rows.extend(sp_rows)

                # 4. Layout/line-based statement parser fallback (handles split lines & regex dates)
                if not _has_valid_rows(page_rows):
                    page_rows = []
                    for candidate_text in (layout_text, raw_text):
                        if not candidate_text.strip():
                            continue
                        line_rows, found_bal = _extract_rows_from_lines(
                            candidate_text.splitlines(),
                            default_currency=default_currency,
                            base_confidence=Decimal("0.8500"),
                            start_row_index=len(all_rows) + 1,
                            initial_balance=running_balance,
                        )
                        if _has_valid_rows(line_rows):
                            page_rows.extend(line_rows)
                            if found_bal is not None:
                                running_balance = found_bal
                                closing_balance = found_bal
                            break

                if _has_valid_rows(page_rows):
                    if running_balance is not None:
                        closing_balance = running_balance
                    for ln in text.splitlines():
                        bm = CLOSING_BAL_RE.search(ln)
                        if bm:
                            bval, bdir, _ = parse_decimal_amount(bm.group("amt"))
                            if bval is not None:
                                closing_balance = -bval if bdir == "debit" else bval

            # 5. OCR fallback if scanned OR native extraction yielded zero valid rows
            if not _has_valid_rows(page_rows):
                page_rows = []
                used_ocr_fallback = True
                try:
                    rendered = page.to_image(resolution=240).original
                    gray = ImageOps.autocontrast(ImageOps.grayscale(rendered), cutoff=1).filter(
                        ImageFilter.SHARPEN
                    )
                    ocr_text = ""
                    for psm in (6, 4):
                        candidate_ocr = pytesseract.image_to_string(
                            gray, lang="eng", config=f"--psm {psm}"
                        )
                        ocr_rows, found_bal = _extract_rows_from_lines(
                            candidate_ocr.splitlines(),
                            default_currency=default_currency,
                            base_confidence=Decimal("0.6800"),
                            start_row_index=len(all_rows) + 1,
                            initial_balance=running_balance,
                        )
                        if candidate_ocr.strip():
                            ocr_text = candidate_ocr
                        if _has_valid_rows(ocr_rows):
                            page_rows.extend(ocr_rows)
                            if found_bal is not None:
                                running_balance = found_bal
                                closing_balance = found_bal
                            break
                    if not page_rows:
                        ocr_chars = len(re.sub(r"\s+", "", ocr_text))
                        diagnostics_notes.append(
                            f"Page {page_num}: text={meaningful_chars} chars, "
                            f"OCR={ocr_chars} chars yielded 0 structured lines"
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
