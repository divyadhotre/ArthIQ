"""Add ingestion review, normalization, duplicate, and reconciliation fields.

Revision ID: 0002_ingestion_ocr_fields
Revises: 0001_initial_schema
Create Date: 2026-12-18 13:10:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_ingestion_ocr_fields"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = postgresql.JSONB(astext_type=sa.Text()).with_variant(sa.JSON(), "sqlite")
MONEY_TYPE = sa.Numeric(precision=19, scale=4)


def upgrade() -> None:
    op.add_column(
        "account_imports",
        sa.Column(
            "document_id",
            sa.Uuid(),
            sa.ForeignKey("uploaded_documents.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "account_imports",
        sa.Column("invalid_rows", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "account_imports",
        sa.Column("stated_closing_balance", MONEY_TYPE, nullable=True),
    )
    op.add_column(
        "account_imports",
        sa.Column(
            "reconciliation_status",
            sa.String(24),
            nullable=False,
            server_default="pending",
        ),
    )
    op.add_column(
        "account_imports",
        sa.Column("reconciliation_diff", MONEY_TYPE, nullable=True),
    )
    op.add_column(
        "account_imports",
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "account_imports",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.drop_constraint("uq_import_row_fingerprint", "transaction_import_rows", type_="unique")
    op.alter_column(
        "transaction_import_rows",
        "parsed_date",
        existing_type=sa.Date(),
        nullable=True,
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("normalized_description", sa.String(512), nullable=False, server_default=""),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("merchant_name", sa.String(160), nullable=True),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("transaction_type", sa.String(24), nullable=False, server_default="expense"),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("direction", sa.String(12), nullable=False, server_default="debit"),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("external_ref", sa.String(120), nullable=True),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("tax_amount", MONEY_TYPE, nullable=True),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("duplicate_status", sa.String(24), nullable=False, server_default="none"),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column(
            "matched_transaction_id",
            sa.Uuid(),
            sa.ForeignKey("transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column(
            "counterparty_account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column(
            "linked_transaction_id",
            sa.Uuid(),
            sa.ForeignKey("transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("validation_errors", JSON_TYPE, nullable=False, server_default=sa.text("'[]'")),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("is_excluded", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column("user_corrected", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "transaction_import_rows",
        sa.Column(
            "committed_transaction_id",
            sa.Uuid(),
            sa.ForeignKey("transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_unique_constraint(
        "uq_import_row_batch_idx",
        "transaction_import_rows",
        ["import_id", "row_index"],
    )
    op.create_index(
        "ix_import_rows_user_fp",
        "transaction_import_rows",
        ["user_id", "row_fingerprint"],
    )


def downgrade() -> None:
    op.drop_index("ix_import_rows_user_fp", table_name="transaction_import_rows")
    op.drop_constraint("uq_import_row_batch_idx", "transaction_import_rows", type_="unique")
    for col in (
        "committed_transaction_id",
        "user_corrected",
        "is_excluded",
        "validation_errors",
        "linked_transaction_id",
        "counterparty_account_id",
        "matched_transaction_id",
        "duplicate_status",
        "tax_amount",
        "external_ref",
        "direction",
        "transaction_type",
        "merchant_name",
        "normalized_description",
    ):
        op.drop_column("transaction_import_rows", col)

    op.execute("DELETE FROM transaction_import_rows WHERE parsed_date IS NULL")
    op.alter_column(
        "transaction_import_rows",
        "parsed_date",
        existing_type=sa.Date(),
        nullable=False,
    )
    op.create_unique_constraint(
        "uq_import_row_fingerprint",
        "transaction_import_rows",
        ["user_id", "row_fingerprint"],
    )

    for col in (
        "cancelled_at",
        "confirmed_at",
        "reconciliation_diff",
        "reconciliation_status",
        "stated_closing_balance",
        "invalid_rows",
        "document_id",
    ):
        op.drop_column("account_imports", col)
