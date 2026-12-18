"""Unit tests for deterministic Decimal financial arithmetic and ledger rules."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal

import pytest
from app.core.exceptions import DomainValidationError
from app.services.financial_engine import (
    compute_account_balances,
    compute_budget_consumption,
    compute_cashflow_summary,
    compute_category_totals,
    compute_savings_contributions_total,
    signed_account_effect,
)


@dataclass
class _Entry:
    transaction_type: str
    direction: str
    amount: Decimal
    currency: str = "INR"
    status: str = "posted"
    source: str = "manual"
    category_id: uuid.UUID | None = None


@dataclass
class _Contribution:
    amount: Decimal


def test_decimal_exactness_avoids_float_drift() -> None:
    entries = [
        _Entry(transaction_type="income", direction="credit", amount=Decimal("0.1000")),
        _Entry(transaction_type="income", direction="credit", amount=Decimal("0.2000")),
        _Entry(transaction_type="expense", direction="debit", amount=Decimal("0.0500")),
    ]
    summary = compute_cashflow_summary(entries)
    assert summary.gross_income == Decimal("0.3000")
    assert summary.net_expense == Decimal("0.0500")
    assert summary.net_cash_flow == Decimal("0.2500")


def test_account_balances_separate_ledger_available_and_reconciled() -> None:
    entries = [
        _Entry(
            transaction_type="adjustment",
            direction="credit",
            amount=Decimal("25000.0000"),
            status="reconciled",
            source="opening_balance",
        ),
        _Entry(
            transaction_type="income",
            direction="credit",
            amount=Decimal("10000.0000"),
            status="posted",
        ),
        _Entry(
            transaction_type="expense",
            direction="debit",
            amount=Decimal("1500.0000"),
            status="pending",
        ),
        _Entry(
            transaction_type="income",
            direction="credit",
            amount=Decimal("5000.0000"),
            status="pending",
        ),
        _Entry(
            transaction_type="expense",
            direction="debit",
            amount=Decimal("9999.0000"),
            status="voided",
        ),
    ]
    breakdown = compute_account_balances(entries, currency="INR", normal_balance="asset")
    assert breakdown.ledger_balance == Decimal("35000.0000")
    # Available reduces by pending debit (1500) and does NOT add unsettled pending credit (5000)
    assert breakdown.available_balance == Decimal("33500.0000")
    assert breakdown.reconciled_balance == Decimal("25000.0000")
    assert breakdown.pending_debits == Decimal("1500.0000")
    assert breakdown.pending_credits == Decimal("5000.0000")


def test_credit_card_available_balance_uses_credit_limit() -> None:
    entries = [
        _Entry(
            transaction_type="expense",
            direction="debit",
            amount=Decimal("12500.0000"),
            status="posted",
        ),
        _Entry(
            transaction_type="expense",
            direction="debit",
            amount=Decimal("2500.0000"),
            status="pending",
        ),
    ]
    breakdown = compute_account_balances(
        entries,
        currency="INR",
        normal_balance="liability",
        credit_limit=Decimal("100000.0000"),
    )
    assert breakdown.ledger_balance == Decimal("-12500.0000")
    assert breakdown.available_balance == Decimal("85000.0000")


def test_transfers_and_opening_balance_excluded_and_refunds_netted() -> None:
    cat_food = uuid.uuid4()
    entries = [
        _Entry(
            transaction_type="adjustment",
            direction="credit",
            amount=Decimal("50000.0000"),
            source="opening_balance",
        ),
        _Entry(transaction_type="income", direction="credit", amount=Decimal("80000.0000")),
        _Entry(
            transaction_type="expense",
            direction="debit",
            amount=Decimal("10000.0000"),
            category_id=cat_food,
        ),
        _Entry(
            transaction_type="refund",
            direction="credit",
            amount=Decimal("1250.5000"),
            category_id=cat_food,
        ),
        # Paired internal transfer legs must NOT inflate income or expense
        _Entry(transaction_type="transfer", direction="debit", amount=Decimal("15000.0000")),
        _Entry(transaction_type="transfer", direction="credit", amount=Decimal("15000.0000")),
        # Reversal of an erroneous ₹500 fee
        _Entry(transaction_type="reversal", direction="credit", amount=Decimal("500.0000")),
        # Manual bank interest adjustment tracked separately
        _Entry(
            transaction_type="adjustment",
            direction="credit",
            amount=Decimal("320.0000"),
            source="manual",
        ),
    ]
    summary = compute_cashflow_summary(entries)
    assert summary.gross_income == Decimal("80000.0000")
    assert summary.gross_expense == Decimal("10000.0000")
    assert summary.total_refunds == Decimal("1250.5000")
    assert summary.net_expense == Decimal("8749.5000")
    assert summary.internal_transfer_volume == Decimal("15000.0000")
    assert summary.net_reversals == Decimal("500.0000")
    assert summary.net_adjustments == Decimal("320.0000")
    assert summary.net_cash_flow == Decimal("71750.5000")

    cat_totals = compute_category_totals(entries)
    assert len(cat_totals) == 1
    assert cat_totals[0].category_id == cat_food
    assert cat_totals[0].net_amount == Decimal("8749.5000")

    budget = compute_budget_consumption(
        entries, category_ids={cat_food}, limit_amount=Decimal("8000.0000")
    )
    assert budget.spent_amount == Decimal("8749.5000")
    assert budget.remaining_amount == Decimal("-749.5000")
    assert budget.is_exceeded is True


def test_mixed_currency_aggregation_rejected() -> None:
    entries = [
        _Entry(
            transaction_type="income",
            direction="credit",
            amount=Decimal("100.0000"),
            currency="INR",
        ),
        _Entry(
            transaction_type="income", direction="credit", amount=Decimal("10.0000"), currency="USD"
        ),
    ]
    with pytest.raises(DomainValidationError, match="Cross-currency"):
        compute_cashflow_summary(entries)


def test_savings_contributions_and_invalid_direction_rejected() -> None:
    total = compute_savings_contributions_total(
        [_Contribution(Decimal("2500.2500")), _Contribution(Decimal("7499.7500"))]
    )
    assert total == Decimal("10000.0000")

    with pytest.raises(DomainValidationError, match="Unsupported posting direction"):
        signed_account_effect(direction="sideways", amount=Decimal("10.0000"))
