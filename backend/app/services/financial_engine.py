"""Deterministic Decimal financial calculation engine.

All monetary calculations strictly use `decimal.Decimal` quantized to 4 decimal
places (`NUMERIC(19, 4)`). Never converts money to binary `float`.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import TYPE_CHECKING, Protocol, Union

from app.core.exceptions import DomainValidationError
from app.core.money import MONEY_SCALE

if TYPE_CHECKING:
    from app.models.transactions import Transaction

ZERO = Decimal("0.0000")
HUNDRED = Decimal("100.0000")


class LedgerEntryLike(Protocol):
    """Minimal ledger entry protocol for deterministic financial calculations."""

    currency: str
    status: str
    transaction_type: str
    direction: str
    amount: Decimal
    source: str
    category_id: uuid.UUID | None


class ContributionLike(Protocol):
    """Minimal savings goal contribution protocol."""

    amount: Decimal


LedgerEntry = Union[LedgerEntryLike, "Transaction"]


def _q(value: Decimal) -> Decimal:
    return value.quantize(MONEY_SCALE, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class AccountBalanceBreakdown:
    """Explicitly separates ledger, available, and reconciled balances."""

    currency: str
    ledger_balance: Decimal
    available_balance: Decimal
    reconciled_balance: Decimal
    pending_debits: Decimal
    pending_credits: Decimal


@dataclass(frozen=True)
class CashFlowSummary:
    """Transfer-neutral deterministic cash-flow summary."""

    currency: str
    gross_income: Decimal
    gross_expense: Decimal
    total_refunds: Decimal
    net_expense: Decimal
    net_reversals: Decimal
    net_adjustments: Decimal
    internal_transfer_volume: Decimal
    net_cash_flow: Decimal
    savings_rate_pct: Decimal
    transaction_count: int


@dataclass(frozen=True)
class CategoryTotal:
    """Net category spend or income total (excluding internal transfers)."""

    category_id: uuid.UUID | None
    gross_amount: Decimal
    refund_offset: Decimal
    net_amount: Decimal


@dataclass(frozen=True)
class BudgetConsumption:
    """Deterministic budget usage status."""

    limit_amount: Decimal
    spent_amount: Decimal
    remaining_amount: Decimal
    percent_used: Decimal
    is_exceeded: bool


def signed_account_effect(*, direction: str, amount: Decimal) -> Decimal:
    """Compute signed impact of a single posting leg on its own account balance."""
    if direction == "credit":
        return _q(amount)
    if direction == "debit":
        return _q(-amount)
    raise DomainValidationError(f"Unsupported posting direction: {direction!r}")


def _assert_single_currency(currencies: set[str]) -> str:
    if not currencies:
        return "INR"
    if len(currencies) > 1:
        raise DomainValidationError(
            "Cross-currency aggregation requires explicit FX conversion; "
            "mixed currencies rejected.",
            error_code="MIXED_CURRENCY_AGGREGATION",
        )
    return next(iter(currencies))


def compute_account_balances(
    transactions: Iterable[LedgerEntry],
    *,
    currency: str = "INR",
    normal_balance: str = "asset",
    credit_limit: Decimal | None = None,
) -> AccountBalanceBreakdown:
    """Derive ledger, available, and reconciled balances from account transactions.

    Rules:
    - Voided transactions never affect any balance.
    - Ledger balance sums posted + reconciled entries (including opening-balance adjustments).
    - Available balance reduces asset balances by pending debits immediately while ignoring
      unsettled pending credits; for credit cards with a limit,
      available = limit + ledger + pending_debits.
    """
    ledger = ZERO
    reconciled = ZERO
    pending_debits = ZERO
    pending_credits = ZERO

    for tx in transactions:
        tx_currency = tx.currency
        if tx_currency != currency:
            raise DomainValidationError(
                f"Transaction currency {tx_currency} does not match account currency {currency}.",
                error_code="CURRENCY_MISMATCH",
            )
        status = tx.status
        if status == "voided":
            continue

        effect = signed_account_effect(
            direction=tx.direction,
            amount=Decimal(tx.amount),
        )
        if status == "pending":
            if effect < ZERO:
                pending_debits += effect
            else:
                pending_credits += effect
        elif status in ("posted", "reconciled"):
            ledger += effect
            if status == "reconciled":
                reconciled += effect

    if normal_balance == "liability" and credit_limit is not None:
        available = _q(credit_limit + ledger + pending_debits)
    else:
        available = _q(ledger + pending_debits)

    return AccountBalanceBreakdown(
        currency=currency,
        ledger_balance=_q(ledger),
        available_balance=available,
        reconciled_balance=_q(reconciled),
        pending_debits=_q(abs(pending_debits)),
        pending_credits=_q(pending_credits),
    )


def compute_cashflow_summary(
    transactions: Iterable[LedgerEntry], *, default_currency: str = "INR"
) -> CashFlowSummary:
    """Compute transfer-neutral income, expense, refund, and net cash-flow summary.

    Rules:
    - Considers only `posted` and `reconciled` entries (`pending` and `voided` excluded).
    - Internal `transfer` entries never inflate income or expense totals.
    - `refund` entries offset `gross_expense` (`net_expense = gross_expense - total_refunds`).
    - `opening_balance` adjustments are excluded from period cash flow;
      manual adjustments are tracked separately.
    """
    currencies: set[str] = set()
    gross_income = ZERO
    gross_expense = ZERO
    total_refunds = ZERO
    net_reversals = ZERO
    net_adjustments = ZERO
    transfer_volume = ZERO
    count = 0

    for tx in transactions:
        if tx.status not in ("posted", "reconciled"):
            continue

        count += 1
        currencies.add(tx.currency)
        tx_type = tx.transaction_type
        direction = tx.direction
        amount = Decimal(tx.amount)

        if tx_type == "income":
            gross_income += amount
        elif tx_type == "expense":
            gross_expense += amount
        elif tx_type == "refund":
            total_refunds += amount
        elif tx_type == "transfer":
            if direction == "debit":
                transfer_volume += amount
        elif tx_type == "reversal":
            net_reversals += signed_account_effect(direction=direction, amount=amount)
        elif tx_type == "adjustment" and tx.source != "opening_balance":
            net_adjustments += signed_account_effect(direction=direction, amount=amount)

    resolved_currency = _assert_single_currency(currencies) if currencies else default_currency
    net_expense = _q(gross_expense - total_refunds)
    net_cash_flow = _q(gross_income - net_expense + net_reversals)

    if gross_income > ZERO:
        savings_rate = ((net_cash_flow / gross_income) * Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    else:
        savings_rate = Decimal("0.00")

    return CashFlowSummary(
        currency=resolved_currency,
        gross_income=_q(gross_income),
        gross_expense=_q(gross_expense),
        total_refunds=_q(total_refunds),
        net_expense=net_expense,
        net_reversals=_q(net_reversals),
        net_adjustments=_q(net_adjustments),
        internal_transfer_volume=_q(transfer_volume),
        net_cash_flow=net_cash_flow,
        savings_rate_pct=savings_rate,
        transaction_count=count,
    )


def compute_category_totals(transactions: Iterable[LedgerEntry]) -> list[CategoryTotal]:
    """Compute net expense per category (gross minus refunds), excluding transfers."""
    buckets: dict[uuid.UUID | None, list[Decimal]] = {}

    for tx in transactions:
        if tx.status not in ("posted", "reconciled"):
            continue
        tx_type = tx.transaction_type
        if tx_type not in ("expense", "refund"):
            continue
        cat_id = tx.category_id
        amount = Decimal(tx.amount)
        if cat_id not in buckets:
            buckets[cat_id] = [ZERO, ZERO]
        if tx_type == "expense":
            buckets[cat_id][0] += amount
        else:
            buckets[cat_id][1] += amount

    results = [
        CategoryTotal(
            category_id=cat_id,
            gross_amount=_q(gross),
            refund_offset=_q(refunds),
            net_amount=_q(gross - refunds),
        )
        for cat_id, (gross, refunds) in buckets.items()
    ]
    results.sort(key=lambda item: item.net_amount, reverse=True)
    return results


def compute_budget_consumption(
    transactions: Iterable[LedgerEntry],
    *,
    category_ids: set[uuid.UUID],
    limit_amount: Decimal,
) -> BudgetConsumption:
    """Compute deterministic budget consumption for a set of categories."""
    if limit_amount <= ZERO:
        raise DomainValidationError("Budget limit must be greater than zero.")

    spent = ZERO
    for tx in transactions:
        if tx.status not in ("posted", "reconciled"):
            continue
        if tx.category_id not in category_ids:
            continue
        tx_type = tx.transaction_type
        amount = Decimal(tx.amount)
        if tx_type == "expense":
            spent += amount
        elif tx_type == "refund":
            spent -= amount

    spent = _q(max(ZERO, spent))
    remaining = _q(limit_amount - spent)
    pct = ((spent / limit_amount) * Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return BudgetConsumption(
        limit_amount=_q(limit_amount),
        spent_amount=spent,
        remaining_amount=remaining,
        percent_used=pct,
        is_exceeded=spent > limit_amount,
    )


def compute_savings_contributions_total(contributions: Iterable[ContributionLike]) -> Decimal:
    """Sum exact Decimal savings goal contributions."""
    total = ZERO
    for item in contributions:
        total += Decimal(item.amount)
    return _q(total)
