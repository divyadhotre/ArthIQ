"""Financial accounts, account types, balance snapshots, statements, and imports."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    CURRENCY_STR,
    JSON_VARIANT,
    MONEY_NUMERIC,
    UUID_TYPE,
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class AccountType(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """System or user-defined financial account classification."""

    __tablename__ = "account_types"
    __table_args__ = (
        UniqueConstraint("user_id", "code", name="uq_account_type_user_code"),
        CheckConstraint(
            "normal_balance IN ('asset', 'liability')",
            name="ck_account_type_normal_balance",
        ),
    )

    # NULL user_id = system-defined global account type; non-NULL = user-defined custom type
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    code: Mapped[str] = mapped_column(String(48), nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    normal_balance: Mapped[str] = mapped_column(String(16), nullable=False, default="asset")
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Account(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """User-owned financial account (savings, current, cash wallet, credit card, etc.)."""

    __tablename__ = "accounts"
    __table_args__ = (
        UniqueConstraint("user_id", "name", name="uq_account_user_name"),
        Index("ix_accounts_user_archived", "user_id", "is_archived"),
        CheckConstraint("char_length(currency) = 3", name="ck_account_currency_iso4217"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("account_types.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    institution_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    masked_number: Mapped[str | None] = mapped_column(String(16), nullable=True)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    opening_balance: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.0000")
    )
    opening_balance_date: Mapped[date] = mapped_column(Date, nullable=False)
    credit_limit: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    account_type: Mapped[AccountType] = relationship()


class AccountBalanceSnapshot(Base, UUIDPrimaryKeyMixin):
    """Point-in-time balance snapshot explicitly tagged with balance_kind."""

    __tablename__ = "account_balance_snapshots"
    __table_args__ = (
        Index("ix_acct_snap_user_acct_date", "user_id", "account_id", "as_of_date"),
        CheckConstraint(
            "balance_kind IN ('ledger', 'available', 'reconciled')",
            name="ck_snapshot_balance_kind",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False
    )
    as_of_date: Mapped[date] = mapped_column(Date, nullable=False)
    balance_kind: Mapped[str] = mapped_column(String(20), nullable=False, default="ledger")
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AccountStatement(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """External statement header used for reconciliation against ledger balances."""

    __tablename__ = "account_statements"
    __table_args__ = (
        Index("ix_acct_stmt_user_acct", "user_id", "account_id"),
        CheckConstraint(
            "reconciliation_status IN ('pending', 'reconciled', 'discrepancy')",
            name="ck_stmt_recon_status",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False
    )
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    stated_opening_balance: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    stated_closing_balance: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    computed_closing_balance: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    reconciliation_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending"
    )
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")


class AccountImport(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Idempotent statement or receipt import batch header."""

    __tablename__ = "account_imports"
    __table_args__ = (
        UniqueConstraint("user_id", "file_sha256", "account_id", name="uq_import_user_file_acct"),
        Index("ix_acct_import_user_status", "user_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False
    )
    statement_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("account_statements.id", ondelete="SET NULL"), nullable=True
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("uploaded_documents.id", ondelete="SET NULL"), nullable=True
    )
    source_format: Mapped[str] = mapped_column(String(24), nullable=False)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    total_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    committed_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    invalid_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    stated_closing_balance: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    reconciliation_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending"
    )
    reconciliation_diff: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict[str, object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=dict
    )
