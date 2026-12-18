"""Shared deterministic feature engineering for train/serve parity."""

from __future__ import annotations

from decimal import Decimal

from ml.preprocessing.text_normalizer import clean_narration, normalize_merchant_key

FEATURE_SCHEMA_VERSION = "1.0.0"


def amount_to_bucket(amount: Decimal) -> str:
    """Bucket exact Decimal INR amount into order-of-magnitude signal without floats."""
    abs_amt = abs(amount)
    if abs_amt < Decimal("200"):
        return "micro"
    if abs_amt < Decimal("1000"):
        return "small"
    if abs_amt < Decimal("5000"):
        return "medium"
    if abs_amt < Decimal("20000"):
        return "large"
    return "major"


def build_categorizer_text(
    *,
    description: str,
    merchant_name: str | None = None,
    transaction_type: str = "expense",
    amount: Decimal = Decimal("0"),
) -> str:
    """Produce unified feature string used identically at training and inference time."""
    cleaned_desc = clean_narration(description)
    cleaned_merch = normalize_merchant_key(merchant_name or "")
    amt_bucket = amount_to_bucket(amount)
    tx_type_clean = (transaction_type or "expense").strip().lower()

    parts: list[str] = []
    if cleaned_desc:
        parts.append(cleaned_desc)
    if cleaned_merch:
        # Weight explicit merchant field twice so user/alias resolution aids classification
        parts.append(cleaned_merch)
        parts.append(f"merch_{cleaned_merch.replace(' ', '_')}")
    if parts:
        parts.append(f"txtype_{tx_type_clean}")
        parts.append(f"amt_{amt_bucket}")
    return " ".join(parts).strip()
