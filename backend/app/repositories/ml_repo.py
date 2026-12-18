"""Repository for ML artifacts, user feedback, anomalies, recurring patterns, and forecasts."""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.intelligence import (
    AnomalyResult,
    ForecastResult,
    ModelVersion,
    PredictionFeedback,
    RecurringPaymentPattern,
)
from app.models.transactions import (
    Merchant,
    MerchantAlias,
    Transaction,
    TransactionCategory,
    TransactionCategoryRule,
    TransactionFeedback,
)


class MLRepository:
    """User-isolated database queries supporting ML training signal and persisted predictions."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_or_register_model_version(
        self,
        *,
        model_name: str,
        version: str,
        dataset_manifest_hash: str,
        metrics_json: dict[str, object],
    ) -> ModelVersion:
        existing = self._db.scalar(
            select(ModelVersion).where(
                ModelVersion.model_name == model_name,
                ModelVersion.version == version,
            )
        )
        if existing is not None:
            return existing
        row = ModelVersion(
            model_name=model_name,
            version=version,
            dataset_manifest_hash=dataset_manifest_hash,
            metrics_json=metrics_json,
            is_active=True,
        )
        self._db.add(row)
        self._db.flush()
        return row

    def list_categories_for_user(self, user_id: uuid.UUID) -> list[TransactionCategory]:
        stmt = select(TransactionCategory).where(
            (TransactionCategory.user_id.is_(None)) | (TransactionCategory.user_id == user_id)
        )
        return list(self._db.scalars(stmt).all())

    def list_user_rules(
        self, user_id: uuid.UUID
    ) -> list[tuple[TransactionCategoryRule, TransactionCategory]]:
        stmt = (
            select(TransactionCategoryRule, TransactionCategory)
            .join(
                TransactionCategory,
                TransactionCategoryRule.category_id == TransactionCategory.id,
            )
            .where(
                TransactionCategoryRule.user_id == user_id,
                TransactionCategoryRule.is_active.is_(True),
            )
            .order_by(
                TransactionCategoryRule.priority.asc(), TransactionCategoryRule.created_at.desc()
            )
        )
        return [(r, c) for r, c in self._db.execute(stmt).all()]

    def upsert_category_rule(
        self,
        *,
        user_id: uuid.UUID,
        category_id: uuid.UUID,
        pattern: str,
        priority: int = 10,
    ) -> TransactionCategoryRule:
        clean_pat = pattern.strip().lower()[:200]
        existing = self._db.scalar(
            select(TransactionCategoryRule).where(
                TransactionCategoryRule.user_id == user_id,
                TransactionCategoryRule.pattern == clean_pat,
            )
        )
        if existing is not None:
            existing.category_id = category_id
            existing.is_active = True
            existing.priority = min(existing.priority, priority)
            self._db.flush()
            return existing
        rule = TransactionCategoryRule(
            user_id=user_id,
            category_id=category_id,
            pattern=clean_pat,
            match_field="narration",
            priority=priority,
            is_active=True,
        )
        self._db.add(rule)
        self._db.flush()
        return rule

    def add_standalone_feedback(
        self,
        *,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        previous_category_id: uuid.UUID | None,
        corrected_category_id: uuid.UUID,
        reason: str | None,
    ) -> None:
        self._db.add(
            TransactionFeedback(
                user_id=user_id,
                transaction_id=transaction_id,
                previous_category_id=previous_category_id,
                corrected_category_id=corrected_category_id,
                feedback_reason=reason,
            )
        )
        self._db.flush()

    def list_merchants_with_aliases(
        self, user_id: uuid.UUID
    ) -> tuple[list[Merchant], dict[uuid.UUID, list[str]]]:
        merchants = list(
            self._db.scalars(
                select(Merchant).where((Merchant.user_id == user_id) | (Merchant.user_id.is_(None)))
            ).all()
        )
        aliases_rows = list(
            self._db.scalars(
                select(MerchantAlias).where(
                    (MerchantAlias.user_id == user_id) | (MerchantAlias.user_id.is_(None))
                )
            ).all()
        )
        alias_map: dict[uuid.UUID, list[str]] = {}
        for row in aliases_rows:
            alias_map.setdefault(row.merchant_id, []).append(row.alias_pattern)
        return merchants, alias_map

    def list_user_transactions(
        self, user_id: uuid.UUID, *, currency: str | None = None
    ) -> list[Transaction]:
        stmt = select(Transaction).where(
            Transaction.user_id == user_id,
            Transaction.status.in_(("posted", "reconciled")),
        )
        if currency:
            stmt = stmt.where(Transaction.currency == currency)
        stmt = stmt.order_by(Transaction.transaction_date.asc())
        return list(self._db.scalars(stmt).all())

    def get_anomaly(self, user_id: uuid.UUID, anomaly_id: uuid.UUID) -> AnomalyResult | None:
        return self._db.scalar(
            select(AnomalyResult).where(
                AnomalyResult.id == anomaly_id,
                AnomalyResult.user_id == user_id,
            )
        )

    def upsert_anomaly(
        self,
        *,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        model_version_id: uuid.UUID | None,
        severity: str,
        score: Decimal,
        reason_codes: list[str],
    ) -> AnomalyResult:
        existing = self._db.scalar(
            select(AnomalyResult).where(
                AnomalyResult.user_id == user_id,
                AnomalyResult.transaction_id == transaction_id,
            )
        )
        if existing is not None:
            existing.severity = severity
            existing.score = score
            existing.reason_codes = list(reason_codes)
            existing.model_version_id = model_version_id
            self._db.flush()
            return existing
        row = AnomalyResult(
            user_id=user_id,
            transaction_id=transaction_id,
            model_version_id=model_version_id,
            severity=severity,
            score=score,
            reason_codes=list(reason_codes),
            resolution_status="open",
        )
        self._db.add(row)
        self._db.flush()
        return row

    def get_recurring(
        self, user_id: uuid.UUID, pattern_id: uuid.UUID
    ) -> RecurringPaymentPattern | None:
        return self._db.scalar(
            select(RecurringPaymentPattern).where(
                RecurringPaymentPattern.id == pattern_id,
                RecurringPaymentPattern.user_id == user_id,
            )
        )

    def list_recurring(self, user_id: uuid.UUID) -> list[RecurringPaymentPattern]:
        return list(
            self._db.scalars(
                select(RecurringPaymentPattern).where(RecurringPaymentPattern.user_id == user_id)
            ).all()
        )

    def upsert_recurring(
        self,
        *,
        user_id: uuid.UUID,
        merchant_id: uuid.UUID | None,
        label: str,
        cadence: str,
        expected_amount: Decimal,
        currency: str,
        next_expected_date: date | None,
        confidence: Decimal,
        detected_status: str,
    ) -> RecurringPaymentPattern:
        existing = self._db.scalar(
            select(RecurringPaymentPattern).where(
                RecurringPaymentPattern.user_id == user_id,
                RecurringPaymentPattern.label == label,
                RecurringPaymentPattern.cadence == cadence,
                RecurringPaymentPattern.currency == currency,
            )
        )
        if existing is not None:
            existing.merchant_id = merchant_id
            existing.expected_amount = expected_amount
            existing.next_expected_date = next_expected_date
            existing.confidence = confidence
            # Preserve explicit user confirmation or dismissal
            if existing.status not in {"confirmed", "dismissed"}:
                existing.status = detected_status
            self._db.flush()
            return existing
        row = RecurringPaymentPattern(
            user_id=user_id,
            merchant_id=merchant_id,
            label=label,
            cadence=cadence,
            expected_amount=expected_amount,
            currency=currency,
            next_expected_date=next_expected_date,
            confidence=confidence,
            status=detected_status,
        )
        self._db.add(row)
        self._db.flush()
        return row

    def record_prediction_feedback(
        self,
        *,
        user_id: uuid.UUID,
        prediction_type: str,
        target_id: uuid.UUID,
        feedback_value: str,
        notes: str | None,
    ) -> None:
        self._db.add(
            PredictionFeedback(
                user_id=user_id,
                prediction_type=prediction_type,
                target_id=target_id,
                feedback_value=feedback_value,
                notes=notes,
            )
        )
        self._db.flush()

    def replace_latest_forecast(
        self,
        *,
        user_id: uuid.UUID,
        model_version_id: uuid.UUID | None,
        points: list[tuple[date, Decimal, Decimal, Decimal]],
        currency: str,
        data_sufficiency: str,
    ) -> None:
        # Store daily horizon points cleanly without unbounded growth per date
        existing_rows = list(
            self._db.scalars(
                select(ForecastResult).where(
                    ForecastResult.user_id == user_id,
                    ForecastResult.currency == currency,
                )
            ).all()
        )
        for row in existing_rows:
            self._db.delete(row)
        self._db.flush()
        for f_date, p10, p50, p90 in points:
            self._db.add(
                ForecastResult(
                    user_id=user_id,
                    model_version_id=model_version_id,
                    forecast_date=f_date,
                    p10_balance=p10,
                    p50_balance=p50,
                    p90_balance=p90,
                    currency=currency,
                    data_sufficiency=data_sufficiency,
                )
            )
        self._db.flush()
