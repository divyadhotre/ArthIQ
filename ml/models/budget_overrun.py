"""Interpretable budget-overrun probability and pace estimation."""

from __future__ import annotations

import math
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

import numpy as np


@dataclass(frozen=True)
class BudgetOverrunInput:
    """Authoritative ledger + budget cycle inputs for overrun estimation."""

    budget_id: str
    budget_name: str
    currency: str
    limit_amount: Decimal
    spent_to_date: Decimal
    elapsed_days: int
    remaining_days: int
    historical_daily_category_spends: list[Decimal]
    upcoming_recurring_amount: Decimal = Decimal("0.00")


@dataclass(frozen=True)
class BudgetOverrunPrediction:
    """Separates actual spending from projected remaining spend & overrun risk."""

    budget_id: str
    budget_name: str
    currency: str
    limit_amount: Decimal
    actual_spent_to_date: Decimal
    upcoming_recurring_amount: Decimal
    predicted_remaining_discretionary: Decimal
    projected_total_spend: Decimal
    projected_variance: Decimal  # positive => expected overrun above limit
    overrun_probability: Decimal  # 0.0000 - 1.0000
    risk_level: str  # "on_track" | "watch" | "high_risk" | "exceeded"
    explanation: str


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def predict_budget_overrun(inp: BudgetOverrunInput) -> BudgetOverrunPrediction:
    """Estimate probability of exceeding a budget cleanly separating actual vs predicted spend."""
    limit = _q2(inp.limit_amount)
    actual = _q2(max(Decimal("0"), inp.spent_to_date))
    recurring = _q2(max(Decimal("0"), inp.upcoming_recurring_amount))
    elapsed = max(1, inp.elapsed_days)
    remaining = max(0, inp.remaining_days)

    if actual > limit:
        proj_total = actual + recurring
        overrun_amt = _q2(proj_total - limit)
        return BudgetOverrunPrediction(
            budget_id=inp.budget_id,
            budget_name=inp.budget_name,
            currency=inp.currency,
            limit_amount=limit,
            actual_spent_to_date=actual,
            upcoming_recurring_amount=recurring,
            predicted_remaining_discretionary=Decimal("0.00"),
            projected_total_spend=_q2(proj_total),
            projected_variance=overrun_amt,
            overrun_probability=Decimal("1.0000"),
            risk_level="exceeded",
            explanation=(
                f"Actual verified spend ({inp.currency} {actual:,.2f}) has already exceeded the "
                f"budget limit ({inp.currency} {limit:,.2f})."
            ),
        )

    # Blend current cycle pace (60%) and historical category daily average (40%) when history exists
    current_daily_rate = float(actual) / elapsed
    hist_vals = [float(v) for v in inp.historical_daily_category_spends if v >= Decimal("0")]
    if len(hist_vals) >= 7:
        hist_mean = float(np.mean(hist_vals))
        hist_std = float(np.std(hist_vals))
        blended_daily_rate = 0.60 * current_daily_rate + 0.40 * hist_mean
    else:
        hist_std = max(current_daily_rate * 0.5, 50.0)
        blended_daily_rate = current_daily_rate

    if remaining == 0:
        pred_rem_disc = Decimal("0.00")
    else:
        pred_rem_disc = _q2(Decimal(f"{max(0.0, blended_daily_rate * remaining):.4f}"))

    projected_total = _q2(actual + recurring + pred_rem_disc)
    variance = _q2(projected_total - limit)

    # Analytical Gaussian approximation of cumulative remaining variance -> overrun probability
    remaining_budget = float(limit - actual - recurring)
    if remaining_budget <= 0:
        prob = 0.96
    elif remaining == 0:
        prob = 0.02
    else:
        expected_rem = float(pred_rem_disc)
        rem_sigma = max(hist_std * math.sqrt(remaining), max(float(limit) * 0.05, 1.0))
        z = (expected_rem - remaining_budget) / rem_sigma
        prob = 1.0 / (1.0 + math.exp(-1.7 * z))
        prob = max(0.01, min(0.99, prob))

    if prob >= 0.70 or variance > Decimal("0"):
        risk = "high_risk"
    elif prob >= 0.40:
        risk = "watch"
    else:
        risk = "on_track"

    prob_dec = Decimal(f"{prob:.4f}")
    return BudgetOverrunPrediction(
        budget_id=inp.budget_id,
        budget_name=inp.budget_name,
        currency=inp.currency,
        limit_amount=limit,
        actual_spent_to_date=actual,
        upcoming_recurring_amount=recurring,
        predicted_remaining_discretionary=pred_rem_disc,
        projected_total_spend=projected_total,
        projected_variance=variance,
        overrun_probability=prob_dec,
        risk_level=risk,
        explanation=(
            f"Actual spent: {inp.currency} {actual:,.2f}. With {remaining} day(s) remaining, "
            f"projected remaining discretionary spend ({inp.currency} {pred_rem_disc:,.2f}) plus "
            f"scheduled recurring commitments ({inp.currency} {recurring:,.2f}) yields a projected "
            f"cycle total of {inp.currency} {projected_total:,.2f} "
            f"({float(prob_dec) * 100:.1f}% overrun probability)."
        ),
    )
