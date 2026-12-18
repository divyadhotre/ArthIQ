"""Financial transactions, categories, rules, merchants, links, feedback, and history."""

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
    Numeric,
    String,
    Text,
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


class TransactionCategory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """System or user-defined transaction category."""

    __tablename__ = "transaction_categories"
    __table_args__ = (
        UniqueConstraint("user_id", "slug", name="uq_category_user_slug"),
        CheckConstraint(
            "kind IN ('income', 'expense', 'transfer', 'system')",
            name="ck_category_kind",
        ),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="SET NULL"), nullable=True
    )
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="expense")
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Merchant(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Canonical merchant entity (global or user-scoped)."""

    __tablename__ = "merchants"
    __table_args__ = (UniqueConstraint("user_id", "normalized_name", name="uq_merchant_user_norm"),)

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    normalized_name: Mapped[str] = mapped_column(String(160), nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), nullable=False)
    default_category_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="SET NULL"), nullable=True
    )


class MerchantAlias(Base, UUIDPrimaryKeyMixin):
    """Maps raw bank/UPI narration strings to canonical merchants."""

    __tablename__ = "merchant_aliases"
    __table_args__ = (
        UniqueConstraint("user_id", "alias_pattern", name="uq_merchant_alias_pattern"),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    merchant_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("merchants.id", ondelete="CASCADE"), nullable=False
    )
    alias_pattern: Mapped[str] = mapped_column(String(200), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class TransactionCategoryRule(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Deterministic user or system categorization rule."""

    __tablename__ = "transaction_category_rules"
    __table_args__ = (Index("ix_cat_rules_user_priority", "user_id", "priority"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="CASCADE"), nullable=False
    )
    pattern: Mapped[str] = mapped_column(String(200), nullable=False)
    match_field: Mapped[str] = mapped_column(String(32), nullable=False, default="narration")
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class TransactionImportRow(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Staged statement or receipt row prior to idempotent ledger commit."""

    __tablename__ = "transaction_import_rows"
    __table_args__ = (
        UniqueConstraint("import_id", "row_index", name="uq_import_row_batch_idx"),
        Index("ix_import_rows_batch_status", "import_id", "review_status"),
        Index("ix_import_rows_user_fp", "user_id", "row_fingerprint"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    import_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("account_imports.id", ondelete="CASCADE"), nullable=False
    )
    row_index: Mapped[int] = mapped_column(Integer, nullable=False)
    row_fingerprint: Mapped[str] = mapped_column(String(128), nullable=False)
    raw_payload: Mapped[dict[str, object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=dict
    )
    parsed_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    parsed_currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    parsed_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    parsed_description: Mapped[str] = mapped_column(String(512), nullable=False)
    normalized_description: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    merchant_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    transaction_type: Mapped[str] = mapped_column(String(24), nullable=False, default="expense")
    direction: Mapped[str] = mapped_column(String(12), nullable=False, default="debit")
    external_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tax_amount: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    suggested_category_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="SET NULL"), nullable=True
    )
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 4), nullable=True)
    duplicate_status: Mapped[str] = mapped_column(String(24), nullable=False, default="none")
    matched_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE,
        ForeignKey(
            "transactions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_import_row_matched_tx",
        ),
        nullable=True,
    )
    counterparty_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True
    )
    linked_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE,
        ForeignKey(
            "transactions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_import_row_linked_tx",
        ),
        nullable=True,
    )
    validation_errors: Mapped[list[object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=list
    )
    is_excluded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    user_corrected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    committed_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE,
        ForeignKey(
            "transactions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_import_row_committed_tx",
        ),
        nullable=True,
    )
    review_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="review_required"
    )


class Transaction(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Authoritative personal financial ledger entry."""

    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_tx_amount_positive"),
        CheckConstraint(
            "transaction_type IN "
            "('income', 'expense', 'transfer', 'refund', 'reversal', 'adjustment')",
            name="ck_tx_type",
        ),
        CheckConstraint(
            "direction IN ('debit', 'credit')",
            name="ck_tx_direction",
        ),
        CheckConstraint(
            "status IN ('pending', 'posted', 'voided', 'reconciled')",
            name="ck_tx_status",
        ),
        CheckConstraint("char_length(currency) = 3", name="ck_tx_currency_iso4217"),
        UniqueConstraint("user_id", "idempotency_key", name="uq_tx_user_idempotency"),
        Index("ix_tx_user_date", "user_id", "transaction_date"),
        Index("ix_tx_user_acct_status", "user_id", "account_id", "status"),
        Index("ix_tx_user_type_status", "user_id", "transaction_type", "status"),
        Index("ix_tx_transfer_group", "transfer_group_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    counterparty_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True
    )
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    transaction_type: Mapped[str] = mapped_column(String(24), nullable=False)
    direction: Mapped[str] = mapped_column(String(12), nullable=False)
    merchant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("merchants.id", ondelete="SET NULL"), nullable=True
    )
    merchant_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    description: Mapped[str] = mapped_column(String(512), nullable=False)
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="SET NULL"), nullable=True
    )
    transaction_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    posting_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="posted")
    source: Mapped[str] = mapped_column(String(40), nullable=False, default="manual")
    import_reference_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_import_rows.id", ondelete="SET NULL"), nullable=True
    )
    linked_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    transfer_group_id: Mapped[uuid.UUID | None] = mapped_column(UUID_TYPE, nullable=True)
    user_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class TransactionLink(Base, UUIDPrimaryKeyMixin):
    """Explicit semantic relationship between two transactions (refund, reversal, transfer pair)."""

    __tablename__ = "transaction_links"
    __table_args__ = (
        UniqueConstraint(
            "source_transaction_id", "target_transaction_id", "link_type", name="uq_tx_link"
        ),
        CheckConstraint(
            "link_type IN ('refund_of', 'reversal_of', 'transfer_pair', 'adjustment_for')",
            name="ck_tx_link_type",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    source_transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    target_transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    link_type: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class TransactionAttachment(Base, UUIDPrimaryKeyMixin):
    """Associates a privately stored receipt/document with a transaction."""

    __tablename__ = "transaction_attachments"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("uploaded_documents.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class TransactionFeedback(Base, UUIDPrimaryKeyMixin):
    """User correction signal for categorization/merchant resolution."""

    __tablename__ = "transaction_feedback"
    __table_args__ = (Index("ix_tx_feedback_user", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    previous_category_id: Mapped[uuid.UUID | None] = mapped_column(UUID_TYPE, nullable=True)
    corrected_category_id: Mapped[uuid.UUID | None] = mapped_column(UUID_TYPE, nullable=True)
    feedback_reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class TransactionHistory(Base, UUIDPrimaryKeyMixin):
    """Immutable change history for edits and void operations on ledger entries."""

    __tablename__ = "transaction_history"
    __table_args__ = (Index("ix_tx_history_tx", "transaction_id", "changed_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="CASCADE"), nullable=False
    )
    change_type: Mapped[str] = mapped_column(String(32), nullable=False)
    changed_fields: Mapped[dict[str, object]] = mapped_column(
        JSON_VARIANT, nullable=False, default=dict
    )
    reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
