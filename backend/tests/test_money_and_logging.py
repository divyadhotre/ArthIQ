"""Tests for exact Decimal financial primitives and sensitive log redaction."""

from __future__ import annotations

from decimal import Decimal

import pytest
from pydantic import BaseModel, ValidationError

from app.core.logging import REDACTED_VALUE, redact_sensitive
from app.core.money import CurrencyCode, ExactMoney, PositiveExactMoney


class _SampleMoneyModel(BaseModel):
    amount: PositiveExactMoney
    balance: ExactMoney
    currency: CurrencyCode


def test_exact_decimal_parses_strings_and_rejects_floats() -> None:
    model = _SampleMoneyModel(amount="1499.50", balance="0", currency="inr")
    assert model.amount == Decimal("1499.5000")
    assert model.balance == Decimal("0.0000")
    assert model.currency == "INR"

    dumped = model.model_dump(mode="json")
    assert dumped["amount"] == "1499.5000"
    assert isinstance(dumped["amount"], str)


def test_binary_float_rejected_for_money() -> None:
    with pytest.raises(ValidationError, match="Binary float is prohibited"):
        _SampleMoneyModel(amount=1499.5, balance="0", currency="INR")


def test_zero_or_negative_rejected_for_positive_money() -> None:
    with pytest.raises(ValidationError, match="greater than zero"):
        _SampleMoneyModel(amount="0.0000", balance="100", currency="INR")


def test_more_than_four_decimal_places_rejected() -> None:
    with pytest.raises(ValidationError, match="4 decimal places"):
        _SampleMoneyModel(amount="10.12345", balance="10", currency="INR")


def test_redact_sensitive_scrubs_secrets_recursively() -> None:
    payload = {
        "user": "alice@example.com",
        "password": "my-secret-password",
        "nested": {
            "authorization": "Bearer abc.def.ghi",
            "amount": "250.0000",
        },
        "items": [{"refresh_token": "tok_123", "status": "ok"}],
    }
    redacted = redact_sensitive(payload)
    assert redacted["password"] == REDACTED_VALUE
    assert redacted["nested"]["authorization"] == REDACTED_VALUE
    assert redacted["nested"]["amount"] == "250.0000"
    assert redacted["items"][0]["refresh_token"] == REDACTED_VALUE
    assert redacted["items"][0]["status"] == "ok"
