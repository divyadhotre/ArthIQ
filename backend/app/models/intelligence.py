"""ML Intelligence ORM models: model registry versions, recurring, anomalies, forecasts, feedback."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    CURRENCY_STR,
    JSON_VARIANT,
    MONEY_NUMERIC,
    UUID_TYPE,
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class ModelVersion(Base, UUIDPrimaryKeyMixin):
    """Registered ML model artifact metadata and verified offline metrics."""

    __tablename__ = "model_versions"
    __table_args__ = (UniqueConstraint("model_name", "version", name="uq_model_name_version"),)

    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    version: Mapped[str] = mapped_column(String(48), nullable=False)
    dataset_manifest_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    metrics_json: Mapped[dict[str, object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=dict
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class RecurringPaymentPattern(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Detected or user-confirmed recurring commitment (rent, EMI, SIP, subscription)."""

    __tablename__ = "recurring_payment_patterns"
    __table_args__ = (Index("ix_recurring_user_status", "user_id", "status"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    merchant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("merchants.id", ondelete="SET NULL"), nullable=True
    )
    label: Mapped[str] = mapped_column(String(160), nullable=False)
    cadence: Mapped[str] = mapped_column(String(24), nullable=False)
    expected_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    next_expected_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="detected")


class AnomalyResult(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Explainable anomaly or duplicate-charge detection output."""

    __tablename__ = "anomaly_results"
    __table_args__ = (Index("ix_anomaly_user_status", "user_id", "resolution_status"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    model_version_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("model_versions.id", ondelete="SET NULL"), nullable=True
    )
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    score: Mapped[Decimal] = mapped_column(Numeric(6, 4), nullable=False)
    reason_codes: Mapped[list[object]] = mapped_column(JSON_VARIANT, nullable=False, default=list)
    resolution_status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")


class ForecastResult(Base, UUIDPrimaryKeyMixin):
    """Probabilistic cash-flow forecast point with explicit p10/p50/p90 bands."""

    __tablename__ = "forecast_results"
    __table_args__ = (Index("ix_forecast_user_date", "user_id", "forecast_date"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    model_version_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("model_versions.id", ondelete="SET NULL"), nullable=True
    )
    forecast_date: Mapped[date] = mapped_column(Date, nullable=False)
    p10_balance: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    p50_balance: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    p90_balance: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    data_sufficiency: Mapped[str] = mapped_column(String(32), nullable=False, default="baseline")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class PredictionFeedback(Base, UUIDPrimaryKeyMixin):
    """User feedback on recurring, anomaly, or forecast predictions."""

    __tablename__ = "prediction_feedback"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    prediction_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(UUID_TYPE, nullable=False)
    feedback_value: Mapped[str] = mapped_column(String(48), nullable=False)
    notes: Mapped[str | None] = mapped_column(String(240), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
