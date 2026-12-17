"""Document processing ORM models: private uploads, extraction jobs, fields, reviews."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    UUID_TYPE,
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class UploadedDocument(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Private user-uploaded financial statement or receipt metadata."""

    __tablename__ = "uploaded_documents"
    __table_args__ = (Index("ix_uploaded_docs_user_sha", "user_id", "sha256_hash"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    original_filename: Mapped[str] = mapped_column(String(240), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    byte_size: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    document_kind: Mapped[str] = mapped_column(String(32), nullable=False)


class ExtractionJob(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Asynchronous OCR or statement parsing job state."""

    __tablename__ = "extraction_jobs"
    __table_args__ = (Index("ix_extract_job_user_status", "user_id", "status"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("uploaded_documents.id", ondelete="CASCADE"), nullable=False
    )
    processor: Mapped[str] = mapped_column(String(48), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class ExtractedField(Base, UUIDPrimaryKeyMixin):
    """Individual extracted key-value field with OCR/parser confidence score."""

    __tablename__ = "extracted_fields"
    __table_args__ = (Index("ix_extracted_field_job", "job_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("extraction_jobs.id", ondelete="CASCADE"), nullable=False
    )
    field_name: Mapped[str] = mapped_column(String(80), nullable=False)
    field_value: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)


class DocumentReview(Base, UUIDPrimaryKeyMixin):
    """User verification/approval decision on extracted document data."""

    __tablename__ = "document_reviews"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("extraction_jobs.id", ondelete="CASCADE"), nullable=False
    )
    decision: Mapped[str] = mapped_column(String(24), nullable=False)
    reviewer_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
