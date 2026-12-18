"""Receipt image OCR parser using Pillow preprocessing and Tesseract OCR."""

from __future__ import annotations

import io
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import pytesseract
from PIL import Image, ImageOps

from app.services.ingestion.types import (
    ExtractedFieldRecord,
    ParsedCandidateRow,
    ParsedImportOutput,
)
from app.services.normalisation import parse_decimal_amount, parse_indian_date

TOTAL_LINE_RE = re.compile(
    r"(?:GRAND\s+TOTAL|NET\s+TOTAL|TOTAL\s+AMOUNT|AMOUNT\s+PAYABLE|TOTAL)\s*[:\-]?\s*"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)
TAX_LINE_RE = re.compile(
    r"(?:GST|CGST|SGST|IGST|VAT|TAX)\s*(?:@?\s*\d+(?:\.\d+)?%\s*)?[:\-]?\s*"
    r"(?P<amt>(?:₹|INR|Rs\.?\s*)?[\d,]+(?:\.\d{1,2})?)(?!\s*%)",
    re.IGNORECASE,
)
DATE_SEARCH_RE = re.compile(
    r"(\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{2,4})"
)
ANY_AMOUNT_RE = re.compile(r"(?:₹|INR|Rs\.?\s*)?([\d,]+\.\d{2})")


def _configure_tesseract(tesseract_cmd: str) -> None:
    if tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
        return
    win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if win_default.is_file():
        pytesseract.pytesseract.tesseract_cmd = str(win_default)


def preprocess_receipt_image(raw_bytes: bytes) -> Image.Image:
    """Apply EXIF rotation, grayscale conversion, contrast boost, and upscaling if small."""
    with Image.open(io.BytesIO(raw_bytes)) as opened:
        img = ImageOps.exif_transpose(opened)
        gray = ImageOps.grayscale(img)
        enhanced = ImageOps.autocontrast(gray, cutoff=1)
        if enhanced.width < 900:
            scale = 2
            enhanced = enhanced.resize(
                (enhanced.width * scale, enhanced.height * scale),
                Image.Resampling.LANCZOS,
            )
        return enhanced.copy()


def parse_receipt_ocr_text(
    ocr_text: str,
    *,
    ocr_mean_conf: Decimal,
    default_currency: str = "INR",
) -> ParsedImportOutput:
    """Extract merchant, date, total amount, tax, and currency from OCR text cleanly."""
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in ocr_text.splitlines() if ln.strip()]
    fields: list[ExtractedFieldRecord] = []

    # Merchant candidate: first non-numeric meaningful line (skip generic headers like TAX INVOICE)
    merchant: str | None = None
    for ln in lines[:5]:
        if re.search(r"^(TAX\s+INVOICE|RECEIPT|BILL\s+OF\s+SUPPLY|CASH\s+MEMO)$", ln, re.I):
            continue
        if len(ln) >= 3 and re.search(r"[A-Za-z]{3,}", ln):
            merchant = ln[:140]
            break

    # Date extraction
    extracted_date: date | None = None
    for ln in lines:
        m = DATE_SEARCH_RE.search(ln)
        if m:
            candidate = parse_indian_date(m.group(1))
            if candidate is not None:
                extracted_date = candidate
                break

    # Total & Currency extraction (never invent an amount if absent)
    extracted_total: Decimal | None = None
    detected_ccy: str | None = None
    for ln in lines:
        tm = TOTAL_LINE_RE.search(ln)
        if tm:
            amt, _, ccy = parse_decimal_amount(tm.group("amt"))
            if amt is not None and amt > Decimal("0"):
                extracted_total = amt
                detected_ccy = ccy or detected_ccy

    if extracted_total is None:
        # Fallback: largest decimal money figure on receipt, marked lower confidence
        candidates: list[Decimal] = []
        for ln in lines:
            for match in ANY_AMOUNT_RE.finditer(ln):
                amt, _, ccy = parse_decimal_amount(match.group(0))
                if amt is not None and amt > Decimal("0"):
                    candidates.append(amt)
                    detected_ccy = ccy or detected_ccy
        if candidates:
            extracted_total = max(candidates)

    tax_total = Decimal("0.0000")
    found_tax = False
    for ln in lines:
        txm = TAX_LINE_RE.search(ln)
        if txm:
            t_amt, _, _ = parse_decimal_amount(txm.group("amt"))
            if t_amt is not None and t_amt > Decimal("0"):
                tax_total += t_amt
                found_tax = True

    currency = detected_ccy or default_currency
    if merchant:
        fields.append(ExtractedFieldRecord("merchant", merchant, ocr_mean_conf))
    if extracted_date:
        fields.append(ExtractedFieldRecord("date", extracted_date.isoformat(), ocr_mean_conf))
    if extracted_total is not None:
        fields.append(ExtractedFieldRecord("total_amount", str(extracted_total), ocr_mean_conf))
    if found_tax:
        fields.append(ExtractedFieldRecord("tax_amount", str(tax_total), ocr_mean_conf))
    fields.append(ExtractedFieldRecord("currency", currency, ocr_mean_conf))

    errors: list[str] = []
    if extracted_date is None:
        errors.append("OCR could not confidently extract receipt date; manual review required")
    if extracted_total is None:
        errors.append("OCR could not extract total amount; manual entry required")
    if not merchant:
        errors.append("OCR could not identify merchant name")

    desc = f"Receipt: {merchant}" if merchant else "Uploaded receipt (review required)"
    candidate_row = ParsedCandidateRow(
        row_index=1,
        raw_payload={"ocr_text": ocr_text[:4000]},
        parsed_date=extracted_date,
        parsed_amount=extracted_total if extracted_total is not None else Decimal("0.0000"),
        parsed_currency=currency,
        direction="debit",
        raw_description=desc,
        tax_amount=tax_total if found_tax else None,
        confidence=ocr_mean_conf if not errors else min(ocr_mean_conf, Decimal("0.5500")),
        validation_errors=errors,
    )

    return ParsedImportOutput(
        processor="tesseract_receipt_ocr",
        rows=[candidate_row],
        extracted_fields=fields,
    )


def parse_receipt_image(
    raw_bytes: bytes,
    *,
    default_currency: str = "INR",
    tesseract_cmd: str = "",
) -> ParsedImportOutput:
    """Preprocess receipt image and run Tesseract OCR."""
    _configure_tesseract(tesseract_cmd)
    preprocessed = preprocess_receipt_image(raw_bytes)
    ocr_text = pytesseract.image_to_string(preprocessed, lang="eng")

    try:
        data = pytesseract.image_to_data(
            preprocessed, lang="eng", output_type=pytesseract.Output.DICT
        )
        confs = [
            int(c) for c in data.get("conf", []) if str(c).lstrip("-").isdigit() and int(c) >= 0
        ]
        mean_pct = (sum(confs) / len(confs)) if confs else 50.0
    except Exception:
        mean_pct = 50.0

    mean_conf = Decimal(str(round(mean_pct / 100.0, 4))).quantize(
        Decimal("0.0001"), rounding=ROUND_HALF_UP
    )
    mean_conf = max(Decimal("0.1000"), min(Decimal("0.9900"), mean_conf))

    return parse_receipt_ocr_text(
        ocr_text,
        ocr_mean_conf=mean_conf,
        default_currency=default_currency,
    )
