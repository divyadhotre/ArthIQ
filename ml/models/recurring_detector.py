"""Recurring payment and commitment pattern detection."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

import numpy as np

_CADENCE_WINDOWS: tuple[tuple[str, int, int, int], ...] = (
    ("weekly", 6, 8, 7),
    ("biweekly", 12, 16, 14),
    ("monthly", 26, 35, 30),
    ("quarterly", 84, 98, 91),
    ("annual", 350, 380, 365),
)


@dataclass(frozen=True)
class RecurringCandidateRecord:
    """Posted transaction input for recurring cadence detection."""

    transaction_id: uuid.UUID
    transaction_date: datetime
    amount: Decimal
    currency: str
    transaction_type: str
    merchant_id: uuid.UUID | None
    merchant_key: str
    label: str


@dataclass(frozen=True)
class DetectedRecurringPattern:
    """Detected recurring commitment candidate with cadence, tolerance, and confidence."""

    merchant_id: uuid.UUID | None
    merchant_key: str
    label: str
    cadence: str  # "weekly" | "biweekly" | "monthly" | "quarterly" | "annual"
    expected_amount: Decimal
    currency: str
    occurrence_count: int
    last_observed_date: date
    next_expected_date: date
    confidence: Decimal
    status: str  # "detected" | "provisional"
    explanation: str


def _classify_cadence(median_days: float) -> tuple[str, int] | None:
    for cadence_name, low_d, high_d, nominal_d in _CADENCE_WINDOWS:
        if low_d <= median_days <= high_d:
            return cadence_name, nominal_d
    return None


def detect_recurring_patterns(
    records: list[RecurringCandidateRecord],
    *,
    max_amount_cv: float = 0.25,
    max_interval_cv: float = 0.30,
) -> list[DetectedRecurringPattern]:
    """Detect recurring financial commitments across >= 2 cycles; never promotes singletons."""
    eligible = [
        r
        for r in records
        if r.transaction_type in {"expense", "transfer"}
        and r.amount > Decimal("0")
        and r.merchant_key.strip()
    ]
    if len(eligible) < 2:
        return []

    grouped: dict[tuple[str, str], list[RecurringCandidateRecord]] = {}
    for rec in eligible:
        grouped.setdefault((rec.merchant_key.strip(), rec.currency), []).append(rec)

    results: list[DetectedRecurringPattern] = []
    for (merchant_key, currency), items in grouped.items():
        if len(items) < 2:
            # Strict invariant: single occurrence can never be classified as recurring
            continue

        items_sorted = sorted(items, key=lambda x: x.transaction_date)
        unique_days: list[date] = []
        daily_amounts: list[Decimal] = []
        for item in items_sorted:
            d = item.transaction_date.date()
            if unique_days and d == unique_days[-1]:
                # Same-day repeated charge is not multiple billing cycles
                continue
            unique_days.append(d)
            daily_amounts.append(item.amount)

        if len(unique_days) < 2:
            continue

        intervals = np.diff([d.toordinal() for d in unique_days]).astype(float)
        median_interval = float(np.median(intervals))
        cadence_match = _classify_cadence(median_interval)
        if cadence_match is None:
            continue
        cadence_name, nominal_days = cadence_match

        mean_interval = float(np.mean(intervals))
        interval_cv = (
            float(np.std(intervals) / max(mean_interval, 1.0)) if len(intervals) > 1 else 0.0
        )
        if interval_cv > max_interval_cv:
            continue

        amt_arr = np.array([float(a) for a in daily_amounts], dtype=float)
        med_amt = float(np.median(amt_arr))
        amt_cv = float(np.std(amt_arr) / max(float(np.mean(amt_arr)), 1.0))
        if amt_cv > max_amount_cv:
            continue

        count = len(unique_days)
        # Honest confidence calibration: 2 cycles is provisional (~0.64-0.74), >=3 is higher
        base_conf = 0.64 if count == 2 else min(0.95, 0.78 + 0.05 * min(count - 2, 4))
        penalty = 0.25 * interval_cv + 0.25 * amt_cv
        conf_val = max(0.50, min(0.97, base_conf - penalty))

        expected_amt_dec = Decimal(str(med_amt)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        next_date = unique_days[-1] + timedelta(days=nominal_days)
        merchant_id = next((i.merchant_id for i in reversed(items_sorted) if i.merchant_id), None)
        label = items_sorted[-1].label

        results.append(
            DetectedRecurringPattern(
                merchant_id=merchant_id,
                merchant_key=merchant_key,
                label=label,
                cadence=cadence_name,
                expected_amount=expected_amt_dec,
                currency=currency,
                occurrence_count=count,
                last_observed_date=unique_days[-1],
                next_expected_date=next_date,
                confidence=Decimal(f"{conf_val:.4f}"),
                status="detected" if count >= 3 else "provisional",
                explanation=(
                    f"Observed {count} {cadence_name} cycle(s) around "
                    f"{currency} {expected_amt_dec:,.2f} (median gap {median_interval:.1f}d, "
                    f"amount CV {amt_cv * 100:.1f}%)."
                ),
            )
        )

    results.sort(key=lambda r: (r.confidence, r.expected_amount), reverse=True)
    return results
