"""Reports and export job ORM models."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import JSON_VARIANT, UUID_TYPE, Base, UUIDPrimaryKeyMixin


class GeneratedReport(Base, UUIDPrimaryKeyMixin):
    """Metadata for a user-generated verified financial report."""

    __tablename__ = "generated_reports"
    __table_args__ = (Index("ix_gen_reports_user", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    report_type: Mapped[str] = mapped_column(String(48), nullable=False)
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    parameters_json: Mapped[dict[str, object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=dict
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ReportExport(Base, UUIDPrimaryKeyMixin):
    """Exported file artifact metadata (CSV / PDF) served privately to owner."""

    __tablename__ = "report_exports"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    report_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("generated_reports.id", ondelete="CASCADE"), nullable=False
    )
    export_format: Mapped[str] = mapped_column(String(16), nullable=False)
    storage_key: Mapped[str | None] = mapped_column(String(320), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="ready")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
