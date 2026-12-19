"""Backend orchestration service bridging PostgreSQL user ledger and ml/ pipelines."""

from __future__ import annotations

import sys
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy.orm import Session

# Ensure repository root is importable when Uvicorn runs from backend/
_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from ml.inference.engine import get_ml_inference_engine  # noqa: E402
from ml.models.anomaly_detector import (  # noqa: E402
    LedgerAnomalyInput,
    detect_spending_anomalies,
)
from ml.models.behaviour_insights import (  # noqa: E402
    BehaviourTransactionInput,
    analyze_spending_behaviour,
)
from ml.models.budget_overrun import BudgetOverrunInput, predict_budget_overrun  # noqa: E402
from ml.models.forecaster import forecast_expenses  # noqa: E402
from ml.models.merchant_resolver import CandidateMerchant, resolve_merchant  # noqa: E402
from ml.models.recurring_detector import (  # noqa: E402
    DetectedRecurringPattern,
    RecurringCandidateRecord,
    detect_recurring_patterns,
)
from ml.preprocessing.text_normalizer import normalize_merchant_key  # noqa: E402

from app.core.exceptions import NotFoundError  # noqa: E402
from app.core.seed import seed_system_reference_data  # noqa: E402
from app.repositories.audit_repo import AuditRepository  # noqa: E402
from app.repositories.budget_repo import BudgetRepository  # noqa: E402
from app.repositories.ml_repo import MLRepository  # noqa: E402
from app.repositories.transaction_repo import TransactionRepository  # noqa: E402
from app.repositories.user_repo import UserRepository  # noqa: E402
from app.schemas.ml import (  # noqa: E402
    AnomalyItemResponse,
    AnomalyListResponse,
    AnomalyResolveRequest,
    BudgetOverrunItemResponse,
    BudgetOverrunResponse,
    CategorizeBatchResponse,
    CategorizePredictionResponse,
    CategorizeRequest,
    CategoryAlternativeSchema,
    CategoryBehaviourTrendResponse,
    CategoryFeedbackRequest,
    CategoryFeedbackResponse,
    ExpenseForecastResponse,
    ForecastPointResponse,
    MerchantResolveResponse,
    MLStatusResponse,
    RecurringConfirmRequest,
    RecurringListResponse,
    RecurringPatternResponse,
    SpendingBehaviourResponse,
    SpendingRecommendationResponse,
)
from app.schemas.transactions import TransactionUpdateRequest  # noqa: E402
from app.services.budget_service import BudgetService  # noqa: E402
from app.services.transaction_service import TransactionService  # noqa: E402


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


class MLIntelligenceService:
    """User-isolated ML intelligence orchestration backed by authoritative PostgreSQL data."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = MLRepository(db)
        self._txs = TransactionRepository(db)
        self._budgets = BudgetRepository(db)
        self._users = UserRepository(db)
        self._audit = AuditRepository(db)
        self._engine = get_ml_inference_engine()

    def _ensure_model_record(self) -> uuid.UUID | None:
        manifest = self._engine.get_manifest()
        if manifest is None:
            return None
        row = self._repo.get_or_register_model_version(
            model_name=manifest.model_name,
            version=manifest.version,
            dataset_manifest_hash=manifest.dataset_manifest_hash,
            metrics_json=manifest.metrics,
        )
        return row.id

    def get_status(self) -> MLStatusResponse:
        manifest = self._engine.get_manifest()
        monitoring = self._engine.get_monitoring_snapshot()
        return MLStatusResponse(
            active_model_name=manifest.model_name if manifest else "rule-baseline",
            active_model_version=manifest.version if manifest else None,
            dataset_manifest_hash=manifest.dataset_manifest_hash if manifest else None,
            feature_schema_version=manifest.feature_schema_version if manifest else None,
            registered_metrics=manifest.metrics if manifest else {},
            monitoring=monitoring,
        )

    def categorize_batch(
        self, user_id: uuid.UUID, payload: CategorizeRequest
    ) -> CategorizeBatchResponse:
        seed_system_reference_data(self._db)
        categories = self._repo.list_categories_for_user(user_id)
        by_slug = {c.slug: c for c in categories}
        by_id = {c.id: c for c in categories}

        rules_raw = self._repo.list_user_rules(user_id)
        user_rules = [(rule.pattern, cat.slug) for rule, cat in rules_raw]

        merchants, _ = self._repo.list_merchants_with_aliases(user_id)
        merchant_cat_map: dict[str, str] = {}
        for m in merchants:
            if m.default_category_id and m.default_category_id in by_id:
                norm_m = normalize_merchant_key(m.display_name)
                if norm_m:
                    merchant_cat_map[norm_m] = by_id[m.default_category_id].slug

        self._ensure_model_record()
        predictions: list[CategorizePredictionResponse] = []
        active_ver = "rule-baseline"

        for item in payload.items:
            pred = self._engine.categorize(
                description=item.description,
                merchant_name=item.merchant_name,
                transaction_type=item.transaction_type.value,
                amount=Decimal(item.amount),
                user_rules=user_rules,
                user_merchant_category_map=merchant_cat_map,
                confidence_threshold=payload.confidence_threshold,
            )
            active_ver = pred.model_version
            cat_obj = (
                by_slug.get(pred.predicted_category_slug) if pred.predicted_category_slug else None
            )
            alts = [
                CategoryAlternativeSchema(
                    category_id=by_slug[a.category_slug].id if a.category_slug in by_slug else None,
                    category_slug=a.category_slug,
                    category_name=(
                        by_slug[a.category_slug].name
                        if a.category_slug in by_slug
                        else a.category_slug
                    ),
                    confidence=a.confidence,
                )
                for a in pred.top_alternatives
            ]
            predictions.append(
                CategorizePredictionResponse(
                    client_ref=item.client_ref,
                    predicted_category_id=cat_obj.id if cat_obj else None,
                    predicted_category_slug=pred.predicted_category_slug,
                    predicted_category_name=cat_obj.name if cat_obj else None,
                    confidence=pred.confidence,
                    is_unknown=pred.is_unknown,
                    source=pred.source,
                    normalized_text=pred.normalized_text,
                    top_alternatives=alts,
                    explanation=pred.explanation,
                    model_version=pred.model_version,
                )
            )

        return CategorizeBatchResponse(predictions=predictions, model_version=active_ver)

    def submit_category_feedback(
        self,
        user_id: uuid.UUID,
        payload: CategoryFeedbackRequest,
        *,
        request_id: str | None = None,
    ) -> CategoryFeedbackResponse:
        cat = self._txs.get_category_for_user(user_id, payload.corrected_category_id)
        if cat is None:
            raise NotFoundError("Corrected transaction category not found.")

        tx_updated = False
        derived_pattern = payload.rule_pattern
        tx_merchant_name = payload.merchant_name
        if payload.transaction_id is not None:
            tx = self._txs.get_by_id(user_id, payload.transaction_id)
            if tx is None:
                raise NotFoundError("Transaction not found.")
            TransactionService(self._db).update_transaction(
                user_id,
                payload.transaction_id,
                TransactionUpdateRequest(
                    category_id=cat.id,
                    reason=payload.reason or "ml_category_correction",
                ),
                request_id=request_id,
            )
            tx_updated = True
            tx_merchant_name = tx_merchant_name or tx.merchant_name
            if not derived_pattern:
                derived_pattern = normalize_merchant_key(tx.merchant_name or tx.description)
        elif not derived_pattern:
            derived_pattern = normalize_merchant_key(
                payload.merchant_name or payload.description or ""
            )

        rule_created = False
        rule_id: uuid.UUID | None = None
        if payload.create_rule and derived_pattern:
            rule = self._repo.upsert_category_rule(
                user_id=user_id,
                category_id=cat.id,
                pattern=derived_pattern,
            )
            rule_created = True
            rule_id = rule.id

        if tx_merchant_name:
            merch = self._txs.get_or_create_merchant(user_id=user_id, display_name=tx_merchant_name)
            if merch.user_id == user_id:
                merch.default_category_id = cat.id

        self._audit.record(
            user_id=user_id,
            action="ml.category_feedback.submitted",
            resource_type="category",
            resource_id=str(cat.id),
            metadata={"tx_updated": tx_updated, "rule_created": rule_created},
            request_id=request_id,
        )
        self._db.commit()
        return CategoryFeedbackResponse(
            transaction_updated=tx_updated,
            rule_created=rule_created,
            rule_id=rule_id,
            corrected_category_id=cat.id,
            corrected_category_slug=cat.slug,
            message=f"Saved category preference for '{cat.name}'.",
        )

    def resolve_merchant_text(self, user_id: uuid.UUID, raw_text: str) -> MerchantResolveResponse:
        merchants, alias_map = self._repo.list_merchants_with_aliases(user_id)
        candidates = [
            CandidateMerchant(
                merchant_id=m.id,
                display_name=m.display_name,
                normalized_name=m.normalized_name,
                aliases=tuple(alias_map.get(m.id, [])),
            )
            for m in merchants
        ]
        res = resolve_merchant(raw_text, candidates=candidates)
        return MerchantResolveResponse(
            raw_text=raw_text,
            canonical_name=res.canonical_name,
            normalized_key=res.normalized_key,
            matched_merchant_id=res.matched_merchant_id,
            confidence=res.confidence,
            match_source=res.match_source,
            explanation=res.explanation,
        )

    def _category_slug_map(self, user_id: uuid.UUID) -> dict[uuid.UUID, tuple[str, str]]:
        cats = self._repo.list_categories_for_user(user_id)
        return {c.id: (c.slug, c.name) for c in cats}

    def list_anomalies(
        self, user_id: uuid.UUID, *, currency: str = "INR", lookback_days: int = 90
    ) -> AnomalyListResponse:
        txs = self._repo.list_user_transactions(user_id, currency=currency)
        cat_map = self._category_slug_map(user_id)
        model_ver_id = self._ensure_model_record()

        inputs = [
            LedgerAnomalyInput(
                transaction_id=tx.id,
                transaction_date=_to_utc(tx.transaction_date),
                amount=Decimal(tx.amount),
                currency=tx.currency,
                transaction_type=tx.transaction_type,
                category_slug=cat_map[tx.category_id][0] if tx.category_id in cat_map else None,
                merchant_key=normalize_merchant_key(tx.merchant_name or tx.description),
                merchant_display=tx.merchant_name,
                description=tx.description,
            )
            for tx in txs
        ]
        summary = detect_spending_anomalies(inputs, lookback_days=lookback_days)
        tx_by_id = {tx.id: tx for tx in txs}
        items: list[AnomalyItemResponse] = []

        for item in summary.anomalies:
            persisted = self._repo.upsert_anomaly(
                user_id=user_id,
                transaction_id=item.transaction_id,
                model_version_id=model_ver_id,
                severity=item.severity,
                score=item.score,
                reason_codes=item.reason_codes,
            )
            tx = tx_by_id[item.transaction_id]
            items.append(
                AnomalyItemResponse(
                    id=persisted.id,
                    transaction_id=tx.id,
                    transaction_date=_to_utc(tx.transaction_date),
                    description=tx.description,
                    merchant_name=tx.merchant_name,
                    category_slug=item.category_slug,
                    amount=Decimal(tx.amount),
                    currency=tx.currency,
                    severity=item.severity,  # type: ignore[arg-type]
                    score=float(item.score),
                    reason_codes=item.reason_codes,
                    resolution_status=persisted.resolution_status,
                    explanation=item.explanation,
                )
            )
        self._db.commit()
        return AnomalyListResponse(
            data_sufficiency=summary.data_sufficiency,
            analyzed_count=summary.analyzed_count,
            items=items,
            message=summary.message,
        )

    def resolve_anomaly(
        self,
        user_id: uuid.UUID,
        anomaly_id: uuid.UUID,
        payload: AnomalyResolveRequest,
        *,
        request_id: str | None = None,
    ) -> dict[str, object]:
        row = self._repo.get_anomaly(user_id, anomaly_id)
        if row is None:
            raise NotFoundError("Anomaly record not found.")
        row.resolution_status = payload.resolution_status
        self._repo.record_prediction_feedback(
            user_id=user_id,
            prediction_type="anomaly",
            target_id=row.id,
            feedback_value=payload.resolution_status,
            notes=payload.notes,
        )
        self._audit.record(
            user_id=user_id,
            action="ml.anomaly.resolved",
            resource_type="anomaly",
            resource_id=str(row.id),
            metadata={"status": payload.resolution_status},
            request_id=request_id,
        )
        self._db.commit()
        return {"id": str(row.id), "resolution_status": row.resolution_status}

    def _compute_recurring(
        self, user_id: uuid.UUID, *, currency: str | None = None
    ) -> list[DetectedRecurringPattern]:
        txs = self._repo.list_user_transactions(user_id, currency=currency)
        candidates = [
            RecurringCandidateRecord(
                transaction_id=tx.id,
                transaction_date=_to_utc(tx.transaction_date),
                amount=Decimal(tx.amount),
                currency=tx.currency,
                transaction_type=tx.transaction_type,
                merchant_id=tx.merchant_id,
                merchant_key=normalize_merchant_key(tx.merchant_name or tx.description),
                label=tx.merchant_name or tx.description[:120],
            )
            for tx in txs
        ]
        return detect_recurring_patterns(candidates)

    def list_recurring(self, user_id: uuid.UUID, *, currency: str = "INR") -> RecurringListResponse:
        patterns = self._compute_recurring(user_id, currency=currency)
        items: list[RecurringPatternResponse] = []
        for pat in patterns:
            persisted = self._repo.upsert_recurring(
                user_id=user_id,
                merchant_id=pat.merchant_id,
                label=pat.label,
                cadence=pat.cadence,
                expected_amount=pat.expected_amount,
                currency=pat.currency,
                next_expected_date=pat.next_expected_date,
                confidence=pat.confidence,
                detected_status=pat.status,
            )
            items.append(
                RecurringPatternResponse(
                    id=persisted.id,
                    merchant_id=persisted.merchant_id,
                    label=persisted.label,
                    cadence=persisted.cadence,
                    expected_amount=Decimal(persisted.expected_amount),
                    currency=persisted.currency,
                    next_expected_date=persisted.next_expected_date,
                    confidence=float(persisted.confidence),
                    status=persisted.status,
                    occurrence_count=pat.occurrence_count,
                    explanation=pat.explanation,
                )
            )
        self._db.commit()
        return RecurringListResponse(items=items, total=len(items))

    def confirm_recurring(
        self,
        user_id: uuid.UUID,
        pattern_id: uuid.UUID,
        payload: RecurringConfirmRequest,
        *,
        request_id: str | None = None,
    ) -> dict[str, object]:
        row = self._repo.get_recurring(user_id, pattern_id)
        if row is None:
            raise NotFoundError("Recurring pattern not found.")
        row.status = payload.status
        self._repo.record_prediction_feedback(
            user_id=user_id,
            prediction_type="recurring",
            target_id=row.id,
            feedback_value=payload.status,
            notes=payload.notes,
        )
        self._audit.record(
            user_id=user_id,
            action="ml.recurring.updated",
            resource_type="recurring_pattern",
            resource_id=str(row.id),
            metadata={"status": payload.status},
            request_id=request_id,
        )
        self._db.commit()
        return {"id": str(row.id), "status": row.status}

    def get_expense_forecast(
        self,
        user_id: uuid.UUID,
        *,
        currency: str = "INR",
        horizon_days: int = 30,
    ) -> ExpenseForecastResponse:
        txs = self._repo.list_user_transactions(user_id, currency=currency)
        daily_records = [
            (_to_utc(tx.transaction_date).date(), Decimal(tx.amount))
            for tx in txs
            if tx.transaction_type == "expense"
        ]
        recurring = self._compute_recurring(user_id, currency=currency)
        summary = forecast_expenses(
            daily_records,
            currency=currency,
            horizon_days=horizon_days,
            recurring_patterns=recurring,
        )
        if summary.daily_points:
            model_ver_id = self._ensure_model_record()
            self._repo.replace_latest_forecast(
                user_id=user_id,
                model_version_id=model_ver_id,
                points=[
                    (p.forecast_date, p.p10_expense, p.p50_expense, p.p90_expense)
                    for p in summary.daily_points
                ],
                currency=currency,
                data_sufficiency=summary.data_sufficiency,
            )
            self._db.commit()

        return ExpenseForecastResponse(
            currency=summary.currency,
            horizon_days=summary.horizon_days,
            data_sufficiency=summary.data_sufficiency,
            history_days=summary.history_days,
            active_expense_days=summary.active_expense_days,
            model_version=summary.model_version,
            predicted_total_p10=summary.predicted_total_p10,
            predicted_total_p50=summary.predicted_total_p50,
            predicted_total_p90=summary.predicted_total_p90,
            backtest_daily_mae=summary.backtest_daily_mae,
            warning=summary.warning,
            explanation=summary.explanation,
            daily_points=[
                ForecastPointResponse(
                    forecast_date=p.forecast_date,
                    p10_expense=p.p10_expense,
                    p50_expense=p.p50_expense,
                    p90_expense=p.p90_expense,
                    recurring_component=p.recurring_component,
                    discretionary_component=p.discretionary_component,
                )
                for p in summary.daily_points
            ],
        )

    def predict_budget_overruns(self, user_id: uuid.UUID) -> BudgetOverrunResponse:
        budgets = BudgetService(self._db).list_budgets(user_id, include_inactive=False).items
        if not budgets:
            return BudgetOverrunResponse(items=[], total=0)

        all_txs = self._repo.list_user_transactions(user_id)
        today = datetime.now(UTC).date()
        recurring_by_currency: dict[str, list[DetectedRecurringPattern]] = {}

        results: list[BudgetOverrunItemResponse] = []
        for b in budgets:
            if b.currency not in recurring_by_currency:
                recurring_by_currency[b.currency] = self._compute_recurring(
                    user_id, currency=b.currency
                )
            cat_set = set(b.category_ids)
            # Historical daily totals prior to current cycle for baseline spend rate
            daily_hist: dict[object, Decimal] = {}
            for tx in all_txs:
                if tx.currency != b.currency or tx.transaction_type != "expense":
                    continue
                if cat_set and tx.category_id not in cat_set:
                    continue
                tx_d = _to_utc(tx.transaction_date).date()
                if tx_d < b.period_start:
                    daily_hist[tx_d] = daily_hist.get(tx_d, Decimal("0.00")) + Decimal(tx.amount)

            upcoming_rec = Decimal("0.00")
            if not cat_set:
                for pat in recurring_by_currency[b.currency]:
                    if today < pat.next_expected_date <= b.period_end:
                        upcoming_rec += pat.expected_amount

            elapsed_days = max(1, (today - b.period_start).days + 1)
            remaining_days = max(0, (b.period_end - today).days)
            pred = predict_budget_overrun(
                BudgetOverrunInput(
                    budget_id=str(b.id),
                    budget_name=b.name,
                    currency=b.currency,
                    limit_amount=Decimal(b.limit_amount),
                    spent_to_date=Decimal(b.spent_amount),
                    elapsed_days=elapsed_days,
                    remaining_days=remaining_days,
                    historical_daily_category_spends=list(daily_hist.values()),
                    upcoming_recurring_amount=upcoming_rec,
                )
            )
            results.append(
                BudgetOverrunItemResponse(
                    budget_id=b.id,
                    budget_name=pred.budget_name,
                    currency=pred.currency,
                    limit_amount=pred.limit_amount,
                    actual_spent_to_date=pred.actual_spent_to_date,
                    upcoming_recurring_amount=pred.upcoming_recurring_amount,
                    predicted_remaining_discretionary=pred.predicted_remaining_discretionary,
                    projected_total_spend=pred.projected_total_spend,
                    projected_variance=pred.projected_variance,
                    overrun_probability=float(pred.overrun_probability),
                    risk_level=pred.risk_level,  # type: ignore[arg-type]
                    explanation=pred.explanation,
                )
            )

        return BudgetOverrunResponse(items=results, total=len(results))

    def get_spending_insights(
        self, user_id: uuid.UUID, *, currency: str = "INR"
    ) -> SpendingBehaviourResponse:
        txs = self._repo.list_user_transactions(user_id, currency=currency)
        cat_map = self._category_slug_map(user_id)
        recurring = self._compute_recurring(user_id, currency=currency)

        inputs = [
            BehaviourTransactionInput(
                transaction_date=_to_utc(tx.transaction_date),
                amount=Decimal(tx.amount),
                currency=tx.currency,
                transaction_type=tx.transaction_type,
                category_slug=cat_map[tx.category_id][0] if tx.category_id in cat_map else None,
                category_name=cat_map[tx.category_id][1] if tx.category_id in cat_map else None,
            )
            for tx in txs
        ]
        summary = analyze_spending_behaviour(
            inputs,
            recurring_patterns=recurring,
            currency=currency,
            reference_now=datetime.now(UTC),
        )
        return SpendingBehaviourResponse(
            currency=summary.currency,
            data_sufficiency=summary.data_sufficiency,
            current_30d_expense=summary.current_30d_expense,
            previous_30d_expense=summary.previous_30d_expense,
            current_30d_income=summary.current_30d_income,
            recurring_commitment_total=summary.recurring_commitment_total,
            recurring_share_of_expense_pct=summary.recurring_share_of_expense_pct,
            weekend_share_pct=summary.weekend_share_pct,
            category_trends=[
                CategoryBehaviourTrendResponse(
                    category_slug=t.category_slug,
                    category_name=t.category_name,
                    current_window_spend=t.current_window_spend,
                    previous_window_spend=t.previous_window_spend,
                    delta_amount=t.delta_amount,
                    delta_pct=t.delta_pct,
                    share_of_expense_pct=t.share_of_expense_pct,
                )
                for t in summary.category_trends
            ],
            recommendations=[
                SpendingRecommendationResponse(
                    code=r.code,
                    title=r.title,
                    detail=r.detail,
                    estimated_monthly_impact=r.estimated_monthly_impact,
                    currency=r.currency,
                )
                for r in summary.recommendations
            ],
        )
