"""Unit tests for ArthIQ ML preprocessing, categorizer, anomalies, recurring & forecasting."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from ml.inference.engine import ArthIQMLInferenceEngine
from ml.models.anomaly_detector import LedgerAnomalyInput, detect_spending_anomalies
from ml.models.behaviour_insights import (
    BehaviourTransactionInput,
    analyze_spending_behaviour,
)
from ml.models.budget_overrun import BudgetOverrunInput, predict_budget_overrun
from ml.models.forecaster import forecast_expenses
from ml.models.merchant_resolver import CandidateMerchant, resolve_merchant
from ml.models.recurring_detector import (
    RecurringCandidateRecord,
    detect_recurring_patterns,
)
from ml.preprocessing.text_normalizer import clean_narration


def test_narration_cleaning_and_indian_abbreviations() -> None:
    cleaned = clean_narration("UPI/DR/98234120/SWGY*ORDER@OKICICI BENGALURU REF 88212")
    assert "swiggy" in cleaned
    assert "98234120" not in cleaned
    assert "okicici" not in cleaned


def test_merchant_resolution_and_collision_guards() -> None:
    candidates = [
        CandidateMerchant(
            merchant_id=uuid.uuid4(),
            display_name="Swiggy",
            normalized_name="swiggy",
            aliases=("swgy", "swiggy*"),
        ),
        CandidateMerchant(
            merchant_id=uuid.uuid4(),
            display_name="Airtel",
            normalized_name="airtel",
        ),
        CandidateMerchant(
            merchant_id=uuid.uuid4(),
            display_name="Amazon",
            normalized_name="amazon",
        ),
        CandidateMerchant(
            merchant_id=uuid.uuid4(),
            display_name="Ola Cabs",
            normalized_name="ola",
        ),
    ]

    assert (
        resolve_merchant("UPI/DR/451231/SWGY ORDER", candidates=candidates).canonical_name
        == "Swiggy"
    )
    # Distinct brands must never merge via fuzzy similarity
    assert resolve_merchant("AIRBNB STAY GOA", candidates=candidates).canonical_name != "Airtel"
    assert resolve_merchant("AMEX PLATINUM FEE", candidates=candidates).canonical_name != "Amazon"
    assert resolve_merchant("OYO ROOMS PUNE", candidates=candidates).canonical_name != "Ola Cabs"


def test_categorizer_predictions_unknown_abstention_and_user_memory() -> None:
    engine = ArthIQMLInferenceEngine(auto_bootstrap_if_missing=True)

    pred_food = engine.categorize(
        description="UPI/DR/881920/ZOMATO ORDER",
        transaction_type="expense",
        amount=Decimal("420.00"),
    )
    assert pred_food.is_unknown is False
    assert pred_food.predicted_category_slug == "dining-delivery"
    assert pred_food.confidence >= 0.42

    # Uninformative reference must abstain cleanly as unknown
    pred_unknown = engine.categorize(
        description="TXN REF 991234",
        transaction_type="expense",
        amount=Decimal("500.00"),
    )
    assert pred_unknown.is_unknown is True
    assert pred_unknown.predicted_category_slug is None

    # User rule override wins even over pretrained prior
    pred_override = engine.categorize(
        description="AMZN AWS CLOUD HOSTING",
        transaction_type="expense",
        amount=Decimal("1200.00"),
        user_rules=[("aws cloud", "subscriptions-digital")],
    )
    assert pred_override.source == "user_rule_memory"
    assert pred_override.predicted_category_slug == "subscriptions-digital"

    # Internal transfer strictly routes to internal-transfer
    pred_xfer = engine.categorize(
        description="SELF SWEEP HDFC TO SBI",
        transaction_type="transfer",
        amount=Decimal("5000.00"),
    )
    assert pred_xfer.predicted_category_slug == "internal-transfer"


def test_anomaly_detection_neutral_language_and_cold_start() -> None:
    now = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
    thin = [
        LedgerAnomalyInput(
            transaction_id=uuid.uuid4(),
            transaction_date=now - timedelta(days=i),
            amount=Decimal("250.00"),
            currency="INR",
            transaction_type="expense",
            category_slug="dining-delivery",
            merchant_key="swiggy",
            merchant_display="Swiggy",
            description="Lunch",
        )
        for i in range(3)
    ]
    assert (
        detect_spending_anomalies(thin, reference_now=now).data_sufficiency
        == "insufficient_history"
    )

    normal_series = [
        LedgerAnomalyInput(
            transaction_id=uuid.uuid4(),
            transaction_date=now - timedelta(days=30 - i),
            amount=Decimal(str(300 + (i % 4) * 35)),
            currency="INR",
            transaction_type="expense",
            category_slug="dining-delivery",
            merchant_key="swiggy",
            merchant_display="Swiggy",
            description="Routine meal",
        )
        for i in range(18)
    ]
    spike_id = uuid.uuid4()
    normal_series.append(
        LedgerAnomalyInput(
            transaction_id=spike_id,
            transaction_date=now - timedelta(days=1),
            amount=Decimal("16500.00"),
            currency="INR",
            transaction_type="expense",
            category_slug="dining-delivery",
            merchant_key="fine dining",
            merchant_display="Fine Dining",
            description="Banquet dinner",
        )
    )
    summary = detect_spending_anomalies(normal_series, reference_now=now)
    assert summary.data_sufficiency == "sufficient"
    assert any(a.transaction_id == spike_id for a in summary.anomalies)
    for item in summary.anomalies:
        assert "fraud" not in item.explanation.lower()
        assert all("fraud" not in code.lower() for code in item.reason_codes)


def test_recurring_detection_never_confirms_singletons() -> None:
    anchor = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    records = [
        # 3 monthly rent payments -> detected monthly
        RecurringCandidateRecord(
            transaction_id=uuid.uuid4(),
            transaction_date=anchor - timedelta(days=60),
            amount=Decimal("18000.00"),
            currency="INR",
            transaction_type="expense",
            merchant_id=None,
            merchant_key="pg rent landlord",
            label="PG Rent Landlord",
        ),
        RecurringCandidateRecord(
            transaction_id=uuid.uuid4(),
            transaction_date=anchor - timedelta(days=30),
            amount=Decimal("18000.00"),
            currency="INR",
            transaction_type="expense",
            merchant_id=None,
            merchant_key="pg rent landlord",
            label="PG Rent Landlord",
        ),
        RecurringCandidateRecord(
            transaction_id=uuid.uuid4(),
            transaction_date=anchor,
            amount=Decimal("18000.00"),
            currency="INR",
            transaction_type="expense",
            merchant_id=None,
            merchant_key="pg rent landlord",
            label="PG Rent Landlord",
        ),
        # Single charge -> must NEVER be promoted
        RecurringCandidateRecord(
            transaction_id=uuid.uuid4(),
            transaction_date=anchor,
            amount=Decimal("999.00"),
            currency="INR",
            transaction_type="expense",
            merchant_id=None,
            merchant_key="one off store",
            label="One Off Store",
        ),
    ]
    detected = detect_recurring_patterns(records)
    assert len(detected) == 1
    assert detected[0].cadence == "monthly"
    assert detected[0].status == "detected"
    assert detected[0].expected_amount == Decimal("18000.00")


def test_forecaster_sufficiency_and_quantile_intervals() -> None:
    anchor = date(2026, 12, 18)
    thin_records = [(anchor - timedelta(days=i), Decimal("250.00")) for i in range(4)]
    thin_res = forecast_expenses(thin_records, horizon_days=14, as_of_date=anchor)
    assert thin_res.data_sufficiency == "insufficient_history"
    assert thin_res.daily_points == []

    rich_records = [
        (
            anchor - timedelta(days=i),
            Decimal(str(400 + (150 if (anchor - timedelta(days=i)).weekday() >= 5 else 0))),
        )
        for i in range(55)
    ]
    rich_res = forecast_expenses(rich_records, horizon_days=14, as_of_date=anchor)
    assert rich_res.data_sufficiency == "sufficient"
    assert len(rich_res.daily_points) == 14
    assert rich_res.backtest_daily_mae is not None
    assert (
        rich_res.predicted_total_p10 <= rich_res.predicted_total_p50 <= rich_res.predicted_total_p90
    )


def test_budget_overrun_and_behaviour_insights() -> None:
    overrun = predict_budget_overrun(
        BudgetOverrunInput(
            budget_id="b1",
            budget_name="Dining",
            currency="INR",
            limit_amount=Decimal("5000.00"),
            spent_to_date=Decimal("4200.00"),
            elapsed_days=15,
            remaining_days=15,
            historical_daily_category_spends=[Decimal("260.00")] * 14,
            upcoming_recurring_amount=Decimal("0.00"),
        )
    )
    assert overrun.actual_spent_to_date == Decimal("4200.00")
    assert overrun.projected_total_spend > Decimal("5000.00")
    assert overrun.risk_level in {"high_risk", "exceeded"}
    assert overrun.overrun_probability >= Decimal("0.7000")

    now = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)
    beh = analyze_spending_behaviour(
        [
            BehaviourTransactionInput(
                now - timedelta(days=45),
                Decimal("1000.00"),
                "INR",
                "expense",
                "dining-delivery",
                "Dining",
            ),
            BehaviourTransactionInput(
                now - timedelta(days=5),
                Decimal("3000.00"),
                "INR",
                "expense",
                "dining-delivery",
                "Dining",
            ),
            BehaviourTransactionInput(
                now - timedelta(days=3),
                Decimal("500.00"),
                "INR",
                "refund",
                "dining-delivery",
                "Dining",
            ),
        ],
        reference_now=now,
    )
    assert beh.previous_30d_expense == Decimal("1000.00")
    assert beh.current_30d_expense == Decimal("2500.00")
    assert len(beh.recommendations) >= 1
