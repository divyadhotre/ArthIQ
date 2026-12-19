"""Expense forecasting with minimum-history safeguards, seasonality, and uncertainty bands."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

from ml.models.recurring_detector import DetectedRecurringPattern

MIN_DAYS_FOR_BASELINE = 14
MIN_ACTIVE_EXPENSE_DAYS = 5
MIN_DAYS_FOR_SEASONAL_REGRESSION = 45


@dataclass(frozen=True)
class DailyExpenseForecastPoint:
    """Single day expense projection with quantile uncertainty interval."""

    forecast_date: date
    p10_expense: Decimal
    p50_expense: Decimal
    p90_expense: Decimal
    recurring_component: Decimal
    discretionary_component: Decimal


@dataclass(frozen=True)
class ExpenseForecastSummary:
    """Complete horizon expense forecast with sufficiency disclosure & uncertainty."""

    currency: str
    horizon_days: int
    data_sufficiency: str  # "insufficient_history" | "limited_baseline" | "sufficient"
    history_days: int
    active_expense_days: int
    model_version: str
    predicted_total_p10: Decimal
    predicted_total_p50: Decimal
    predicted_total_p90: Decimal
    backtest_daily_mae: Decimal | None
    daily_points: list[DailyExpenseForecastPoint]
    warning: str | None
    explanation: str


def _to_money(val: float) -> Decimal:
    return Decimal(f"{max(0.0, val):.2f}").quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _design_matrix(dates: list[date], start_ordinal: int) -> np.ndarray:
    rows: list[list[float]] = []
    for d in dates:
        day_idx = float(d.toordinal() - start_ordinal) / 30.0
        dow = d.weekday()
        is_weekend = 1.0 if dow >= 5 else 0.0
        is_cycle_start = 1.0 if d.day <= 5 else 0.0
        is_month_end = 1.0 if d.day >= 26 else 0.0
        rows.append([day_idx, is_weekend, is_cycle_start, is_month_end])
    return np.asarray(rows, dtype=float)


def forecast_expenses(
    daily_expense_records: list[tuple[date, Decimal]],
    *,
    currency: str = "INR",
    horizon_days: int = 30,
    recurring_patterns: list[DetectedRecurringPattern] | None = None,
    as_of_date: date | None = None,
) -> ExpenseForecastSummary:
    """Produce calibrated expense forecasts without inventing observations on thin history."""
    anchor = as_of_date or date.today()
    recurring = recurring_patterns or []

    if not daily_expense_records:
        return ExpenseForecastSummary(
            currency=currency,
            horizon_days=horizon_days,
            data_sufficiency="insufficient_history",
            history_days=0,
            active_expense_days=0,
            model_version="forecaster-ridge-quantile-1.0.0",
            predicted_total_p10=Decimal("0.00"),
            predicted_total_p50=Decimal("0.00"),
            predicted_total_p90=Decimal("0.00"),
            backtest_daily_mae=None,
            daily_points=[],
            warning=(
                "No historical expense records available. "
                "Forecast withheld rather than inventing figures."
            ),
            explanation="Insufficient financial history to estimate discretionary spending trends.",
        )

    agg: dict[date, Decimal] = {}
    for tx_date, amt in daily_expense_records:
        if amt > Decimal("0"):
            agg[tx_date] = agg.get(tx_date, Decimal("0")) + amt

    active_days = len(agg)
    min_d = min(agg.keys())
    max_d = max(anchor, max(agg.keys()))
    span_days = (max_d - min_d).days + 1

    # Upcoming known recurring obligations indexed by due date inside horizon
    recurring_due: dict[date, Decimal] = {}
    cadence_step = {
        "weekly": 7,
        "biweekly": 14,
        "monthly": 30,
        "quarterly": 91,
        "annual": 365,
    }
    end_horizon = anchor + timedelta(days=horizon_days)
    for pat in recurring:
        if pat.currency != currency or pat.expected_amount <= Decimal("0"):
            continue
        step = cadence_step.get(pat.cadence, 30)
        cursor = pat.next_expected_date
        while cursor <= anchor:
            cursor = cursor + timedelta(days=step)
        while cursor <= end_horizon:
            recurring_due[cursor] = recurring_due.get(cursor, Decimal("0")) + pat.expected_amount
            cursor = cursor + timedelta(days=step)

    if span_days < MIN_DAYS_FOR_BASELINE or active_days < MIN_ACTIVE_EXPENSE_DAYS:
        recurring_only_total = sum(recurring_due.values(), Decimal("0.00")).quantize(
            Decimal("0.01")
        )
        return ExpenseForecastSummary(
            currency=currency,
            horizon_days=horizon_days,
            data_sufficiency="insufficient_history",
            history_days=span_days,
            active_expense_days=active_days,
            model_version="forecaster-ridge-quantile-1.0.0",
            predicted_total_p10=recurring_only_total,
            predicted_total_p50=recurring_only_total,
            predicted_total_p90=recurring_only_total,
            backtest_daily_mae=None,
            daily_points=[],
            warning=(
                f"Only {span_days} days / {active_days} active expense days observed "
                f"(min {MIN_DAYS_FOR_BASELINE} days and {MIN_ACTIVE_EXPENSE_DAYS} active days). "
                "Showing confirmed recurring commitments without extrapolating spend."
            ),
            explanation="Forecast model withheld pending sufficient historical expense coverage.",
        )

    # Dense daily series filling zero-spend days strictly within observed span
    all_dates = [min_d + timedelta(days=i) for i in range(span_days)]
    series = pd.Series([float(agg.get(d, Decimal("0"))) for d in all_dates], index=all_dates)
    future_dates = [anchor + timedelta(days=i + 1) for i in range(horizon_days)]

    backtest_mae: Decimal | None = None
    if span_days >= MIN_DAYS_FOR_SEASONAL_REGRESSION:
        sufficiency = "sufficient"
        x_hist = _design_matrix(all_dates, min_d.toordinal())
        y_hist = series.to_numpy(dtype=float)

        # Holdout last 7 days for honest residual MAE check when >= 45 days exist
        split = len(all_dates) - 7
        eval_model = Ridge(alpha=2.0)
        eval_model.fit(x_hist[:split], y_hist[:split])
        holdout_pred = np.maximum(0.0, eval_model.predict(x_hist[split:]))
        mae_val = float(np.mean(np.abs(y_hist[split:] - holdout_pred)))
        backtest_mae = _to_money(mae_val)

        model = Ridge(alpha=2.0)
        model.fit(x_hist, y_hist)
        in_sample_pred = np.maximum(0.0, model.predict(x_hist))
        residuals = y_hist - in_sample_pred
        q10_res = float(np.quantile(residuals, 0.15))
        q90_res = float(np.quantile(residuals, 0.85))
        x_future = _design_matrix(future_dates, min_d.toordinal())
        future_disc = np.maximum(0.0, model.predict(x_future))
        explanation = (
            f"Ridge time-trend + weekend/cycle-start seasonality fitted on {span_days} days "
            f"(7-day holdout daily MAE: {currency} {backtest_mae}) plus recurring schedule overlay."
        )
    else:
        sufficiency = "limited_baseline"
        vals = series.to_numpy(dtype=float)
        weekday_means = {
            dow: float(
                np.mean([vals[idx] for idx, d in enumerate(all_dates) if d.weekday() == dow])
            )
            for dow in range(7)
        }
        overall_mean = float(np.mean(vals))
        future_disc = np.asarray(
            [weekday_means.get(d.weekday(), overall_mean) for d in future_dates],
            dtype=float,
        )
        residuals = vals - overall_mean
        q10_res = float(np.quantile(residuals, 0.20))
        q90_res = float(np.quantile(residuals, 0.80))
        mae_val = float(np.mean(np.abs(residuals)))
        backtest_mae = _to_money(mae_val)
        explanation = (
            f"Limited baseline ({span_days} days observed < 45 days): using day-of-week empirical "
            "averages and quantile residual intervals rather than full trend regression."
        )

    points: list[DailyExpenseForecastPoint] = []
    tot_p10 = Decimal("0.00")
    tot_p50 = Decimal("0.00")
    tot_p90 = Decimal("0.00")

    for idx, f_date in enumerate(future_dates):
        rec_amt = recurring_due.get(f_date, Decimal("0.00"))
        disc_p50 = max(0.0, float(future_disc[idx]))
        # Avoid double-counting large recurring bills already modeled explicitly
        disc_adjusted = (
            max(0.0, disc_p50 - float(rec_amt) * 0.25) if rec_amt > Decimal("0") else disc_p50
        )
        p10_val = max(0.0, disc_adjusted + q10_res) + float(rec_amt)
        p50_val = disc_adjusted + float(rec_amt)
        p90_val = max(p50_val, disc_adjusted + q90_res + float(rec_amt))

        p10_d = _to_money(p10_val)
        p50_d = _to_money(p50_val)
        p90_d = _to_money(p90_val)
        points.append(
            DailyExpenseForecastPoint(
                forecast_date=f_date,
                p10_expense=p10_d,
                p50_expense=p50_d,
                p90_expense=p90_d,
                recurring_component=rec_amt.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
                discretionary_component=_to_money(disc_adjusted),
            )
        )
        tot_p10 += p10_d
        tot_p50 += p50_d
        tot_p90 += p90_d

    return ExpenseForecastSummary(
        currency=currency,
        horizon_days=horizon_days,
        data_sufficiency=sufficiency,
        history_days=span_days,
        active_expense_days=active_days,
        model_version="forecaster-ridge-quantile-1.0.0",
        predicted_total_p10=tot_p10,
        predicted_total_p50=tot_p50,
        predicted_total_p90=tot_p90,
        backtest_daily_mae=backtest_mae,
        daily_points=points,
        warning=(
            "Baseline history below 45 days; expect wider uncertainty bounds."
            if sufficiency == "limited_baseline"
            else None
        ),
        explanation=explanation,
    )
