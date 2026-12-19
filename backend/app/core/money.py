"""Exact Decimal monetary primitives and ISO 4217 validation.

Binary floating-point types (`float`) are strictly rejected for financial amounts
to guarantee exact NUMERIC(19, 4) ledger arithmetic.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Annotated, Any

from pydantic import AfterValidator, BeforeValidator, PlainSerializer

MONEY_SCALE = Decimal("0.0001")
MAX_ABS_MONEY = Decimal("999999999999999.9999")  # Fits NUMERIC(19, 4)


def parse_exact_decimal(value: Any) -> Decimal:
    """Parse string/int/Decimal into an exact Decimal while rejecting binary floats."""
    if isinstance(value, bool):
        raise ValueError("Boolean value is not valid for monetary amount")
    if isinstance(value, float):
        raise ValueError("Binary float is prohibited for monetary amounts; pass string or Decimal")
    try:
        if isinstance(value, Decimal):
            parsed = value
        else:
            raw_str = str(value).strip().replace(",", "")
            if raw_str.startswith("₹"):
                raw_str = raw_str[1:].strip()
            parsed = Decimal(raw_str)
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid decimal monetary amount: {value!r}") from exc

    if not parsed.is_finite():
        raise ValueError("Monetary amount must be finite")

    exponent = parsed.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -4:
        raise ValueError("Monetary amount cannot exceed 4 decimal places")

    if abs(parsed) > MAX_ABS_MONEY:
        raise ValueError("Monetary amount exceeds NUMERIC(19, 4) range")

    return parsed.quantize(MONEY_SCALE, rounding=ROUND_HALF_UP)


def validate_positive_decimal(value: Decimal) -> Decimal:
    """Ensure transaction amount is strictly positive."""
    if value <= Decimal("0"):
        raise ValueError("Monetary amount must be greater than zero")
    return value


def validate_iso4217_currency(value: Any) -> str:
    """Validate 3-letter uppercase ISO 4217 currency code."""
    if not isinstance(value, str):
        raise ValueError("Currency code must be a string")
    normalized = value.strip().upper()
    if len(normalized) != 3 or not normalized.isalpha():
        raise ValueError(f"Invalid ISO 4217 currency code: {value!r}")
    return normalized


ExactMoney = Annotated[
    Decimal,
    BeforeValidator(parse_exact_decimal),
    PlainSerializer(lambda d: format(d, "f"), return_type=str),
]

PositiveExactMoney = Annotated[
    Decimal,
    BeforeValidator(parse_exact_decimal),
    AfterValidator(validate_positive_decimal),
    PlainSerializer(lambda d: format(d, "f"), return_type=str),
]

CurrencyCode = Annotated[str, BeforeValidator(validate_iso4217_currency)]
