"""Reusable financial text, merchant, date, amount, and category normalisation service."""

from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from app.core.money import MONEY_SCALE

DEFAULT_MERCHANT_ALIASES: tuple[tuple[str, str, str], ...] = (
    (r"\bSWIGGY\b|SWIGGY\*|INSTAMART", "Swiggy", "dining-delivery"),
    (r"\bZOMATO\b|ZOMATO\s*ORDER", "Zomato", "dining-delivery"),
    (r"\bBIG\s*BASKET\b|BIGBASKET", "BigBasket", "groceries-mess"),
    (r"\bBLINKIT\b|GROFERS", "Blinkit", "groceries-mess"),
    (r"\bZEPTO\b", "Zepto", "groceries-mess"),
    (r"\bDMART\b|AVENUE\s*SUPERMARTS", "DMart", "groceries-mess"),
    (r"\bIRCTC\b|INDIAN\s*RAILWAY", "IRCTC", "transit-fuel"),
    (r"\bUBER\b", "Uber", "transit-fuel"),
    (r"\bOLA\b|ANI\s*TECH", "Ola", "transit-fuel"),
    (r"\bMETRO\b|BMRCL|DMRC|MMRC", "Metro Rail", "transit-fuel"),
    (r"\bAMAZON\b|AMZN", "Amazon", "shopping-personal"),
    (r"\bFLIPKART\b", "Flipkart", "shopping-personal"),
    (r"\bNETFLIX\b", "Netflix", "subscriptions-digital"),
    (r"\bSPOTIFY\b", "Spotify", "subscriptions-digital"),
    (r"\bAPOLLO\b|PHARMEASY|1MG|MEDPLUS", "Pharmacy & Medical", "healthcare-medical"),
    (
        r"\bAIRTEL\b|\bJIO\b|\bBSNL\b|VODAFONE|\bBESCOM\b|TATA\s*POWER",
        "Telecom & Utilities",
        "rent-utilities",
    ),
)

DATE_FORMATS: tuple[str, ...] = (
    "%Y-%m-%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%d/%m/%y",
    "%d-%m-%y",
    "%d.%m.%y",
    "%d %b %Y",
    "%d-%b-%Y",
    "%d/%b/%Y",
    "%d %b, %Y",
    "%d %B %Y",
    "%d %B, %Y",
    "%d-%b-%y",
    "%d/%b/%y",
    "%d %b %y",
    "%b %d, %Y",
    "%b %d %Y",
    "%B %d, %Y",
    "%B %d %Y",
    "%Y/%m/%d",
    "%m/%d/%Y",
)

CURRENCY_MAP: dict[str, str] = {
    "₹": "INR",
    "RS": "INR",
    "RS.": "INR",
    "INR": "INR",
    "$": "USD",
    "USD": "USD",
    "€": "EUR",
    "EUR": "EUR",
    "£": "GBP",
    "GBP": "GBP",
}

REFUND_HINTS = re.compile(r"\b(REFUND|CASHBACK|REVERSAL\s+CREDIT|REV-?CR)\b", re.IGNORECASE)
REVERSAL_HINTS = re.compile(
    r"\b(REVERSAL|CHARGEBACK|DISPUTE\s+REV|FAILED\s+TXN\s+REV)\b", re.IGNORECASE
)
TRANSFER_HINTS = re.compile(
    r"\b(SELF\s*TRANSFER|SELF-?SWEEP|OWN\s*ACCOUNT|INTERNAL\s*TRANSFER|CC\s*BILL\s*PAY|IMPS/SELF)\b",
    re.IGNORECASE,
)
SALARY_HINTS = re.compile(r"\b(SALARY|PAYROLL|STIPEND|NEFT/SAL|SALARY\s*CREDIT)\b", re.IGNORECASE)
ALLOWANCE_HINTS = re.compile(r"\b(ALLOWANCE|POCKET\s*MONEY|FAMILY\s*TRANSFER)\b", re.IGNORECASE)
RENT_HINTS = re.compile(
    r"\b(RENT|PG\s*RENT|HOSTEL|ELECTRICITY|WATER\s*BILL|BROADBAND|WIFI)\b", re.IGNORECASE
)
EDU_HINTS = re.compile(r"\b(TUITION|SEMESTER|EXAM\s*FEE|EDUCATION\s*LOAN|EMI)\b", re.IGNORECASE)


@dataclass(frozen=True)
class NormalisedTransactionInfo:
    """Result of deterministic description, merchant, type, and category normalisation."""

    cleaned_description: str
    merchant_name: str | None
    transaction_type: str
    direction: str
    suggested_category_slug: str | None
    confidence: Decimal


def parse_indian_date(raw_value: str) -> date | None:
    """Parse common Indian bank statement and ISO date strings safely."""
    text = (raw_value or "").strip()
    if not text:
        return None
    # Strip trailing time component if ISO or space-separated timestamp
    date_part = text.split("T")[0].strip()
    date_part = re.sub(
        r"\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?$",
        "",
        date_part,
        flags=re.IGNORECASE,
    ).strip()
    # Normalize apostrophe short years like 02 Dec'26 -> 02 Dec 26
    date_part = re.sub(r"([A-Za-z])'(\d{2})\b", r"\1 \2", date_part)
    # Collapse repeated spaces and handle Month DD, YYYY spacing
    date_part = re.sub(r"\s+", " ", date_part).strip(" ,.")

    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(date_part, fmt).date()
        except ValueError:
            continue
    return None


def parse_decimal_amount(
    raw_value: str | Decimal | int,
) -> tuple[Decimal | None, str | None, str | None]:
    """Parse formatted monetary text into (positive_decimal, detected_direction, detected_currency).

    Rejects IEEE-754 floats; parses strings like '₹1,24,500.50 Cr', '(450.00)', '-120.00'.
    """
    if isinstance(raw_value, float):
        raise TypeError("Binary float is prohibited in amount normalisation")
    if isinstance(raw_value, Decimal):
        val = raw_value.quantize(MONEY_SCALE, rounding=ROUND_HALF_UP)
        if val < Decimal("0"):
            return abs(val), "debit", None
        return val, None, None

    text = str(raw_value or "").strip()
    if not text or text in ("-", "--", "N/A", "NA"):
        return None, None, None

    detected_dir: str | None = None
    detected_currency: str | None = None

    upper = text.upper()
    if upper.endswith("CR") or upper.endswith("(CR)"):
        detected_dir = "credit"
        text = re.sub(r"\(?CR\)?$", "", text, flags=re.IGNORECASE).strip()
    elif upper.endswith("DR") or upper.endswith("(DR)"):
        detected_dir = "debit"
        text = re.sub(r"\(?DR\)?$", "", text, flags=re.IGNORECASE).strip()

    if text.startswith("(") and text.endswith(")"):
        detected_dir = "debit"
        text = text[1:-1].strip()

    for sym, iso in sorted(CURRENCY_MAP.items(), key=lambda kv: -len(kv[0])):
        if sym in text.upper():
            detected_currency = iso
            text = re.sub(re.escape(sym), "", text, flags=re.IGNORECASE).strip()

    text = text.replace(",", "").replace(" ", "")
    if text.startswith("-"):
        detected_dir = "debit"
        text = text[1:]
    elif text.startswith("+"):
        detected_dir = detected_dir or "credit"
        text = text[1:]

    if not re.match(r"^\d+(\.\d+)?$", text):
        return None, detected_dir, detected_currency

    try:
        parsed = Decimal(text)
    except InvalidOperation:
        return None, detected_dir, detected_currency

    if not parsed.is_finite():
        return None, detected_dir, detected_currency

    return parsed.quantize(MONEY_SCALE, rounding=ROUND_HALF_UP), detected_dir, detected_currency


def clean_description(raw_description: str) -> str:
    """Normalise noisy UPI/NEFT/IMPS/POS narrations into readable text."""
    text = re.sub(r"\s+", " ", (raw_description or "").strip())
    if not text:
        return ""
    # Replace long numeric UTR/reference chains while preserving readable tokens
    cleaned = re.sub(r"\b\d{9,}\b", "", text)
    cleaned = re.sub(r"\bUPI[-/](DR|CR)[-/]", "UPI ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"[*/_|]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -")
    return cleaned or text


def resolve_merchant(
    raw_description: str,
    *,
    custom_aliases: list[tuple[str, str, str | None]] | None = None,
) -> tuple[str | None, str | None]:
    """Resolve canonical merchant display name and optional category slug."""
    upper_text = (raw_description or "").upper()
    if custom_aliases:
        for pattern, display_name, cat_slug in custom_aliases:
            if pattern.upper() in upper_text:
                return display_name, cat_slug

    for regex, display_name, cat_slug in DEFAULT_MERCHANT_ALIASES:
        if re.search(regex, upper_text, flags=re.IGNORECASE):
            return display_name, cat_slug

    # Extract UPI handle prefix e.g. bigbasket@okicici -> Bigbasket
    upi_handle = re.search(r"([A-Za-z][A-Za-z0-9._-]{2,})@[A-Za-z]+", raw_description or "")
    if upi_handle:
        candidate = re.sub(r"[._-]+", " ", upi_handle.group(1)).strip().title()
        if candidate and candidate.lower() not in ("upi", "paytm", "phonepe", "gpay"):
            return candidate[:120], None

    return None, None


def normalise_transaction_record(
    *,
    raw_description: str,
    direction: str,
    custom_aliases: list[tuple[str, str, str | None]] | None = None,
    user_rules: list[tuple[str, str]] | None = None,
) -> NormalisedTransactionInfo:
    """Classify transaction_type, merchant, and category deterministically from raw narration."""
    cleaned = clean_description(raw_description)
    merchant_name, alias_cat_slug = resolve_merchant(raw_description, custom_aliases=custom_aliases)

    tx_type = "income" if direction == "credit" else "expense"
    cat_slug = alias_cat_slug
    confidence = Decimal("0.8500") if merchant_name else Decimal("0.6000")

    if TRANSFER_HINTS.search(raw_description):
        tx_type = "transfer"
        cat_slug = "internal-transfer"
        confidence = Decimal("0.9000")
    elif REVERSAL_HINTS.search(raw_description):
        tx_type = "reversal"
        confidence = Decimal("0.8800")
    elif direction == "credit" and REFUND_HINTS.search(raw_description):
        tx_type = "refund"
        confidence = Decimal("0.9000")
    elif direction == "credit":
        if SALARY_HINTS.search(raw_description):
            cat_slug = cat_slug or "salary-income"
            confidence = Decimal("0.9200")
        elif ALLOWANCE_HINTS.search(raw_description):
            cat_slug = cat_slug or "allowance-family"
            confidence = Decimal("0.8800")
        else:
            cat_slug = cat_slug or "freelance-other-income"
    else:
        if RENT_HINTS.search(raw_description):
            cat_slug = cat_slug or "rent-utilities"
            confidence = Decimal("0.8800")
        elif EDU_HINTS.search(raw_description):
            cat_slug = cat_slug or "education-fees"
            confidence = Decimal("0.8800")

    if user_rules:
        raw_lower = raw_description.lower()
        for pattern, rule_slug in user_rules:
            if pattern.lower() in raw_lower:
                cat_slug = rule_slug
                confidence = Decimal("0.9500")
                break

    return NormalisedTransactionInfo(
        cleaned_description=cleaned,
        merchant_name=merchant_name,
        transaction_type=tx_type,
        direction=direction,
        suggested_category_slug=cat_slug,
        confidence=confidence,
    )


def compute_row_fingerprint(
    *,
    account_id: uuid.UUID,
    tx_date: date | None,
    amount: Decimal,
    direction: str,
    description: str,
    external_ref: str | None = None,
) -> str:
    """Deterministic SHA-256 fingerprint for idempotent matching & duplicate inspection."""
    norm_desc = re.sub(r"\s+", " ", description.strip().lower())
    date_str = tx_date.isoformat() if tx_date else "NO_DATE"
    ref_str = (external_ref or "").strip().lower()
    raw = f"{account_id}|{date_str}|{amount:.4f}|{direction}|{norm_desc}|{ref_str}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
