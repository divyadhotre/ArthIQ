"""Analytical spending behaviour intelligence and grounded financial observations."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from ml.models.recurring_detector import DetectedRecurringPattern


@dataclass(frozen=True)
class BehaviourTransactionInput:
    """Verified non-voided transaction record for behaviour analysis."""

    transaction_date: datetime
    amount: Decimal
    currency: str
    transaction_type: str
    category_slug: str | None
    category_name: str | None


@dataclass(frozen=True)
class CategoryBehaviourTrend:
    """Category-level spending shift between current 30d and prior 30d."""

    category_slug: str
    category_name: str
    current_window_spend: Decimal
    previous_window_spend: Decimal
    delta_amount: Decimal
    delta_pct: Decimal | None
    share_of_expense_pct: Decimal


@dataclass(frozen=True)
class SpendingRecommendation:
    """Non-advisory, ledger-grounded operational observation or savings opportunity."""

    code: str
    title: str
    detail: str
    estimated_monthly_impact: Decimal | None
    currency: str


@dataclass(frozen=True)
class SpendingBehaviourSummary:
    """Comprehensive behavioural summary derived strictly from PostgreSQL ledger records."""

    currency: str
    data_sufficiency: str  # "insufficient_history" | "baseline" | "sufficient"
    current_30d_expense: Decimal
    previous_30d_expense: Decimal
    current_30d_income: Decimal
    recurring_commitment_total: Decimal
    recurring_share_of_expense_pct: Decimal
    weekend_share_pct: Decimal
    category_trends: list[CategoryBehaviourTrend]
    recommendations: list[SpendingRecommendation]


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def analyze_spending_behaviour(
    records: list[BehaviourTransactionInput],
    *,
    recurring_patterns: list[DetectedRecurringPattern] | None = None,
    currency: str = "INR",
    reference_now: datetime | None = None,
) -> SpendingBehaviourSummary:
    """Identify grounded spending shifts, commitment share, and conservative observations."""
    recurring = [r for r in (recurring_patterns or []) if r.currency == currency]
    scoped = [r for r in records if r.currency == currency and r.amount > Decimal("0")]

    if not scoped:
        return SpendingBehaviourSummary(
            currency=currency,
            data_sufficiency="insufficient_history",
            current_30d_expense=Decimal("0.00"),
            previous_30d_expense=Decimal("0.00"),
            current_30d_income=Decimal("0.00"),
            recurring_commitment_total=Decimal("0.00"),
            recurring_share_of_expense_pct=Decimal("0.00"),
            weekend_share_pct=Decimal("0.00"),
            category_trends=[],
            recommendations=[],
        )

    anchor = reference_now or max(r.transaction_date for r in scoped)
    cur_start = anchor - timedelta(days=30)
    prev_start = anchor - timedelta(days=60)

    cur_exp = Decimal("0.00")
    prev_exp = Decimal("0.00")
    cur_inc = Decimal("0.00")
    weekend_exp = Decimal("0.00")

    cat_names: dict[str, str] = {}
    cat_cur: dict[str, Decimal] = {}
    cat_prev: dict[str, Decimal] = {}

    for r in scoped:
        ts = r.transaction_date
        if r.transaction_type == "income" and ts >= cur_start:
            cur_inc += r.amount
        elif r.transaction_type == "expense":
            slug = r.category_slug or "uncategorized"
            cat_names[slug] = r.category_name or "Uncategorized"
            if ts >= cur_start:
                cur_exp += r.amount
                cat_cur[slug] = cat_cur.get(slug, Decimal("0.00")) + r.amount
                if ts.weekday() >= 5:
                    weekend_exp += r.amount
            elif prev_start <= ts < cur_start:
                prev_exp += r.amount
                cat_prev[slug] = cat_prev.get(slug, Decimal("0.00")) + r.amount
        elif r.transaction_type == "refund":
            # Net refunds cleanly against current/prior category expenses (never negative floor)
            slug = r.category_slug or "uncategorized"
            if ts >= cur_start:
                cur_exp = max(Decimal("0.00"), cur_exp - r.amount)
                if slug in cat_cur:
                    cat_cur[slug] = max(Decimal("0.00"), cat_cur[slug] - r.amount)
            elif prev_start <= ts < cur_start:
                prev_exp = max(Decimal("0.00"), prev_exp - r.amount)
                if slug in cat_prev:
                    cat_prev[slug] = max(Decimal("0.00"), cat_prev[slug] - r.amount)

    all_slugs = set(cat_cur.keys()) | set(cat_prev.keys())
    trends: list[CategoryBehaviourTrend] = []
    for slug in all_slugs:
        c_val = _q2(cat_cur.get(slug, Decimal("0.00")))
        p_val = _q2(cat_prev.get(slug, Decimal("0.00")))
        delta = _q2(c_val - p_val)
        delta_pct = _q2((delta / p_val) * Decimal("100")) if p_val >= Decimal("100.00") else None
        share = (
            _q2((c_val / cur_exp) * Decimal("100")) if cur_exp > Decimal("0") else Decimal("0.00")
        )
        trends.append(
            CategoryBehaviourTrend(
                category_slug=slug,
                category_name=cat_names.get(slug, slug),
                current_window_spend=c_val,
                previous_window_spend=p_val,
                delta_amount=delta,
                delta_pct=delta_pct,
                share_of_expense_pct=share,
            )
        )
    trends.sort(key=lambda t: t.current_window_spend, reverse=True)

    rec_total = _q2(
        sum(
            (
                p.expected_amount
                for p in recurring
                if p.cadence in {"monthly", "weekly", "biweekly"}
            ),
            Decimal("0.00"),
        )
    )
    rec_share = (
        _q2((rec_total / cur_exp) * Decimal("100")) if cur_exp > Decimal("0") else Decimal("0.00")
    )
    wknd_share = (
        _q2((weekend_exp / cur_exp) * Decimal("100")) if cur_exp > Decimal("0") else Decimal("0.00")
    )

    recs: list[SpendingRecommendation] = []
    if prev_exp >= Decimal("500") and cur_exp > prev_exp * Decimal("1.15"):
        inc_amt = _q2(cur_exp - prev_exp)
        pct = _q2(((cur_exp - prev_exp) / prev_exp) * Decimal("100"))
        recs.append(
            SpendingRecommendation(
                code="spending_acceleration",
                title="30-day expenses increased above your prior baseline",
                detail=(
                    f"Net expenses rose by {currency} {inc_amt:,.2f} (+{pct}%) "
                    "compared with the prior 30-day window."
                ),
                estimated_monthly_impact=inc_amt,
                currency=currency,
            )
        )

    for trend in trends:
        if (
            trend.delta_pct is not None
            and trend.delta_pct >= Decimal("25.00")
            and trend.delta_amount >= Decimal("500.00")
        ):
            recs.append(
                SpendingRecommendation(
                    code="category_surge",
                    title=f"Higher spending in {trend.category_name}",
                    detail=(
                        f"{trend.category_name} increased by {currency} {trend.delta_amount:,.2f} "
                        f"(+{trend.delta_pct}% vs prior 30 days). Setting a dedicated budget cap "
                        "can track this shift."
                    ),
                    estimated_monthly_impact=trend.delta_amount,
                    currency=currency,
                )
            )
            if len(recs) >= 3:
                break

    if (
        rec_total > Decimal("0")
        and cur_inc > Decimal("0")
        and rec_total > cur_inc * Decimal("0.45")
    ):
        recs.append(
            SpendingRecommendation(
                code="high_recurring_commitment",
                title="High recurring obligation ratio",
                detail=(
                    f"Detected recurring commitments total {currency} {rec_total:,.2f} against "
                    f"30-day income of {currency} {cur_inc:,.2f}; review subscriptions for buffer."
                ),
                estimated_monthly_impact=_q2(rec_total * Decimal("0.10")),
                currency=currency,
            )
        )

    if wknd_share >= Decimal("42.00") and cur_exp >= Decimal("2000"):
        recs.append(
            SpendingRecommendation(
                code="weekend_spend_concentration",
                title="Discretionary weekend spending concentration",
                detail=(
                    f"{wknd_share}% of your last 30-day outflows occurred on Saturdays and Sundays."
                ),
                estimated_monthly_impact=_q2(weekend_exp * Decimal("0.15")),
                currency=currency,
            )
        )

    sufficiency = (
        "sufficient"
        if prev_exp > Decimal("0") and cur_exp > Decimal("0")
        else ("baseline" if len(scoped) >= 5 else "insufficient_history")
    )
    return SpendingBehaviourSummary(
        currency=currency,
        data_sufficiency=sufficiency,
        current_30d_expense=_q2(cur_exp),
        previous_30d_expense=_q2(prev_exp),
        current_30d_income=_q2(cur_inc),
        recurring_commitment_total=rec_total,
        recurring_share_of_expense_pct=rec_share,
        weekend_share_pct=wknd_share,
        category_trends=trends,
        recommendations=recs,
    )
