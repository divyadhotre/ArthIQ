"""Transaction spending-anomaly detection using robust statistics & IsolationForest."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


@dataclass(frozen=True)
class LedgerAnomalyInput:
    """Input record extracted from authoritative user transactions."""

    transaction_id: uuid.UUID
    transaction_date: datetime
    amount: Decimal
    currency: str
    transaction_type: str
    category_slug: str | None
    merchant_key: str
    merchant_display: str | None
    description: str


@dataclass(frozen=True)
class DetectedAnomaly:
    """Explainable spending anomaly result (never labels items as fraud)."""

    transaction_id: uuid.UUID
    severity: str  # "low" | "medium" | "high"
    score: Decimal  # 0.0000 - 1.0000
    reason_codes: list[str]
    explanation: str
    category_slug: str | None
    amount: Decimal
    currency: str


@dataclass(frozen=True)
class AnomalyDetectionSummary:
    """Overall anomaly analysis result with cold-start sufficiency disclosure."""

    data_sufficiency: str  # "insufficient_history" | "baseline" | "sufficient"
    analyzed_count: int
    anomalies: list[DetectedAnomaly]
    message: str


def detect_spending_anomalies(
    records: list[LedgerAnomalyInput],
    *,
    lookback_days: int = 90,
    reference_now: datetime | None = None,
) -> AnomalyDetectionSummary:
    """Detect unusual spending amounts, novel categories, or burst frequency from history."""
    expenses = [r for r in records if r.transaction_type == "expense" and r.amount > Decimal("0")]
    if len(expenses) < 5:
        return AnomalyDetectionSummary(
            data_sufficiency="insufficient_history",
            analyzed_count=len(expenses),
            anomalies=[],
            message=(
                f"At least 5 historical expenses are required before flagging unusual spending "
                f"(currently {len(expenses)})."
            ),
        )

    df = pd.DataFrame(
        [
            {
                "transaction_id": r.transaction_id,
                "ts": pd.Timestamp(r.transaction_date).tz_convert("UTC")
                if pd.Timestamp(r.transaction_date).tzinfo is not None
                else pd.Timestamp(r.transaction_date, tz="UTC"),
                "amount_num": float(r.amount),
                "amount_dec": r.amount,
                "currency": r.currency,
                "category_slug": r.category_slug or "uncategorized",
                "merchant_key": r.merchant_key or "unknown",
                "merchant_display": r.merchant_display or r.description[:40],
                "description": r.description,
            }
            for r in expenses
        ]
    ).sort_values("ts")

    # Fit global robust scale (Median + MAD) across all historical expenses
    amounts = df["amount_num"].to_numpy(dtype=float)
    global_median = float(np.median(amounts))
    global_mad = float(np.median(np.abs(amounts - global_median)))
    global_scale = max(1.4826 * global_mad, max(global_median * 0.25, 1.0))

    # Category counts & category robust baselines
    cat_counts = df["category_slug"].value_counts().to_dict()
    total_count = len(df)
    cat_baselines: dict[str, tuple[float, float, int]] = {}
    for cat_slug, grp in df.groupby("category_slug"):
        vals = grp["amount_num"].to_numpy(dtype=float)
        c_med = float(np.median(vals))
        c_mad = float(np.median(np.abs(vals - c_med)))
        c_scale = max(1.4826 * c_mad, max(c_med * 0.25, 1.0))
        cat_baselines[str(cat_slug)] = (c_med, c_scale, len(vals))

    # Fit IsolationForest when sufficient multivariate history exists (>= 15)
    iso_outliers: set[uuid.UUID] = set()
    iso_scores: dict[uuid.UUID, float] = {}
    if len(df) >= 15:
        feat_df = pd.DataFrame(
            {
                "log_amt": np.log1p(amounts),
                "hour": df["ts"].dt.hour.to_numpy(dtype=float),
                "dow": df["ts"].dt.dayofweek.to_numpy(dtype=float),
                "cat_freq": df["category_slug"].map(cat_counts).to_numpy(dtype=float) / total_count,
            }
        )
        iso = IsolationForest(contamination=0.08, random_state=42, n_estimators=80)
        preds = iso.fit_predict(feat_df)
        raw_decision = -iso.decision_function(feat_df)
        min_d = float(np.min(raw_decision))
        max_d = float(np.max(raw_decision))
        denom = max(max_d - min_d, 1e-6)
        for row_idx, tx_id in enumerate(df["transaction_id"].tolist()):
            if int(preds[row_idx]) == -1:
                iso_outliers.add(tx_id)
            iso_scores[tx_id] = (float(raw_decision[row_idx]) - min_d) / denom

    # Restrict surfaced alerts to recent window (default 90 days) while using full baseline above
    anchor = (
        pd.Timestamp(reference_now).tz_convert("UTC")
        if reference_now and pd.Timestamp(reference_now).tzinfo is not None
        else (pd.Timestamp(reference_now, tz="UTC") if reference_now else df["ts"].max())
    )
    cutoff = anchor - timedelta(days=lookback_days)
    recent_df = df[df["ts"] >= cutoff]

    detected: list[DetectedAnomaly] = []
    for row in recent_df.itertuples(index=False):
        tx_id = row.transaction_id
        amt_val = float(row.amount_num)
        cat_slug = str(row.category_slug)
        cat_med, cat_scale, cat_n = cat_baselines[cat_slug]

        reasons: list[str] = []
        notes: list[str] = []
        score_parts: list[float] = []

        # 1. Amount deviation against category (when >= 3 category samples) or global baseline
        base_med, base_scale, scope_label = (
            (cat_med, cat_scale, f"category '{cat_slug}'")
            if cat_n >= 3
            else (global_median, global_scale, "your historical expenses")
        )
        mod_z = (amt_val - base_med) / base_scale
        ratio = amt_val / max(base_med, 1.0)
        if mod_z >= 3.0 and ratio >= 2.3:
            reasons.append("unusual_amount_spike")
            notes.append(
                f"Amount {row.currency} {row.amount_dec:,.2f} is {ratio:.1f}x higher than "
                f"typical median ({row.currency} {base_med:,.2f}) for {scope_label}."
            )
            score_parts.append(min(0.95, 0.55 + (mod_z - 3.0) * 0.08))

        # 2. Rare or unseen category with non-trivial amount when user has established history
        if total_count >= 10 and cat_counts.get(cat_slug, 0) == 1 and amt_val > global_median:
            reasons.append("unusual_category_activity")
            notes.append(
                f"First recorded spending in '{cat_slug}' above your overall median spend."
            )
            score_parts.append(0.62)

        # 3. 24h merchant burst frequency (>= 3 distinct expenses to same merchant within 24h)
        if row.merchant_key and row.merchant_key != "unknown":
            win_start = row.ts - timedelta(hours=24)
            burst_count = int(
                (
                    (df["merchant_key"] == row.merchant_key)
                    & (df["ts"] >= win_start)
                    & (df["ts"] <= row.ts)
                ).sum()
            )
            if burst_count >= 3:
                reasons.append("unusual_merchant_frequency")
                notes.append(
                    f"{burst_count} transactions to '{row.merchant_display}' within 24 hours."
                )
                score_parts.append(0.70)

        # 4. Multivariate IsolationForest signal corroboration
        if tx_id in iso_outliers and (reasons or iso_scores.get(tx_id, 0.0) >= 0.72):
            reasons.append("multivariate_spending_anomaly")
            if not notes:
                notes.append(
                    "Spending timing, category mix, and amount deviate from your typical baseline."
                )
            score_parts.append(max(0.65, iso_scores.get(tx_id, 0.65)))

        if not reasons:
            continue

        final_score = min(0.99, max(score_parts))
        severity = "high" if final_score >= 0.80 else ("medium" if final_score >= 0.65 else "low")
        detected.append(
            DetectedAnomaly(
                transaction_id=tx_id,
                severity=severity,
                score=Decimal(f"{final_score:.4f}"),
                reason_codes=reasons,
                explanation=" ".join(notes),
                category_slug=None if cat_slug == "uncategorized" else cat_slug,
                amount=row.amount_dec,
                currency=row.currency,
            )
        )

    detected.sort(key=lambda item: item.score, reverse=True)
    sufficiency = "sufficient" if len(expenses) >= 15 else "baseline"
    return AnomalyDetectionSummary(
        data_sufficiency=sufficiency,
        analyzed_count=len(expenses),
        anomalies=detected,
        message=(
            f"Evaluated {len(expenses)} verified expenses; "
            f"identified {len(detected)} unusual activity item(s)."
        ),
    )
