"""SQLAlchemy declarative base, PostgreSQL-first column types, and shared mixins."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, Numeric, String, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Canonical SQL financial type: 15 integer digits + 4 fractional digits
MONEY_NUMERIC = Numeric(precision=19, scale=4, asdecimal=True)
CURRENCY_STR = String(3)
UUID_TYPE = Uuid(as_uuid=True)
JSON_VARIANT = JSONB().with_variant(JSON(), "sqlite")


class Base(DeclarativeBase):
    """Base class for all ArthIQ SQLAlchemy ORM models."""


class UUIDPrimaryKeyMixin:
    """UUID primary key mixin avoiding sequential integer ID enumeration."""

    id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE,
        primary_key=True,
        default=uuid.uuid4,
    )


class TimestampMixin:
    """UTC creation and update timestamps."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
