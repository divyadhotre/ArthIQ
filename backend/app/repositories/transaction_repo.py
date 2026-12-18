"""User-isolated repository for financial transactions, categories, links, and history."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.orm import Session

from app.models.transactions import (
    Merchant,
    Transaction,
    TransactionCategory,
    TransactionFeedback,
    TransactionHistory,
    TransactionLink,
)


class TransactionRepository:
    """Enforces authenticated user_id isolation across all ledger queries."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_by_id(
        self, user_id: uuid.UUID, transaction_id: uuid.UUID, *, for_update: bool = False
    ) -> Transaction | None:
        stmt = select(Transaction).where(
            Transaction.id == transaction_id, Transaction.user_id == user_id
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def get_by_idempotency_key(
        self, user_id: uuid.UUID, idempotency_key: str
    ) -> Transaction | None:
        stmt = select(Transaction).where(
            Transaction.user_id == user_id,
            Transaction.idempotency_key == idempotency_key,
        )
        return self._db.scalar(stmt)

    def get_category_for_user(
        self, user_id: uuid.UUID, category_id: uuid.UUID
    ) -> TransactionCategory | None:
        stmt = select(TransactionCategory).where(
            TransactionCategory.id == category_id,
            or_(TransactionCategory.user_id.is_(None), TransactionCategory.user_id == user_id),
        )
        return self._db.scalar(stmt)

    def list_categories_for_user(self, user_id: uuid.UUID) -> list[TransactionCategory]:
        stmt = (
            select(TransactionCategory)
            .where(
                or_(TransactionCategory.user_id.is_(None), TransactionCategory.user_id == user_id)
            )
            .order_by(TransactionCategory.is_system.desc(), TransactionCategory.name.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_category_by_slug(self, user_id: uuid.UUID, slug: str) -> TransactionCategory | None:
        stmt = select(TransactionCategory).where(
            TransactionCategory.slug == slug,
            or_(TransactionCategory.user_id.is_(None), TransactionCategory.user_id == user_id),
        )
        return self._db.scalar(stmt)

    def create_category(
        self, *, user_id: uuid.UUID, slug: str, name: str, kind: str
    ) -> TransactionCategory:
        cat = TransactionCategory(
            user_id=user_id,
            slug=slug,
            name=name,
            kind=kind,
            is_system=False,
        )
        self._db.add(cat)
        self._db.flush()
        return cat

    def get_or_create_merchant(self, *, user_id: uuid.UUID, display_name: str) -> Merchant:
        normalized = " ".join(display_name.strip().lower().split())
        stmt = select(Merchant).where(
            Merchant.normalized_name == normalized,
            or_(Merchant.user_id.is_(None), Merchant.user_id == user_id),
        )
        existing = self._db.scalar(stmt)
        if existing is not None:
            return existing
        merchant = Merchant(
            user_id=user_id,
            normalized_name=normalized,
            display_name=display_name.strip(),
        )
        self._db.add(merchant)
        self._db.flush()
        return merchant

    def create(self, tx: Transaction) -> Transaction:
        self._db.add(tx)
        self._db.flush()
        return tx

    def add_link(
        self,
        *,
        user_id: uuid.UUID,
        source_transaction_id: uuid.UUID,
        target_transaction_id: uuid.UUID,
        link_type: str,
    ) -> TransactionLink:
        link = TransactionLink(
            user_id=user_id,
            source_transaction_id=source_transaction_id,
            target_transaction_id=target_transaction_id,
            link_type=link_type,
        )
        self._db.add(link)
        self._db.flush()
        return link

    def add_history(
        self,
        *,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        change_type: str,
        changed_fields: dict[str, object],
        reason: str | None = None,
    ) -> TransactionHistory:
        hist = TransactionHistory(
            user_id=user_id,
            transaction_id=transaction_id,
            change_type=change_type,
            changed_fields=changed_fields,
            reason=reason,
        )
        self._db.add(hist)
        self._db.flush()
        return hist

    def add_feedback(
        self,
        *,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        previous_category_id: uuid.UUID | None,
        corrected_category_id: uuid.UUID | None,
        feedback_reason: str | None = None,
    ) -> TransactionFeedback:
        fb = TransactionFeedback(
            user_id=user_id,
            transaction_id=transaction_id,
            previous_category_id=previous_category_id,
            corrected_category_id=corrected_category_id,
            feedback_reason=feedback_reason,
        )
        self._db.add(fb)
        self._db.flush()
        return fb

    def get_refunded_total_for_tx(
        self, user_id: uuid.UUID, original_transaction_id: uuid.UUID
    ) -> Decimal:
        stmt = select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.user_id == user_id,
            Transaction.linked_transaction_id == original_transaction_id,
            Transaction.transaction_type == "refund",
            Transaction.status != "voided",
        )
        total = self._db.scalar(stmt)
        return Decimal(str(total or "0")).quantize(Decimal("0.0001"))

    def list_for_account(self, user_id: uuid.UUID, account_id: uuid.UUID) -> list[Transaction]:
        stmt = (
            select(Transaction)
            .where(Transaction.user_id == user_id, Transaction.account_id == account_id)
            .order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
        )
        return list(self._db.scalars(stmt).all())

    def list_for_user_window(
        self,
        user_id: uuid.UUID,
        *,
        account_id: uuid.UUID | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
    ) -> list[Transaction]:
        stmt = select(Transaction).where(Transaction.user_id == user_id)
        if account_id is not None:
            stmt = stmt.where(Transaction.account_id == account_id)
        if date_from is not None:
            stmt = stmt.where(Transaction.transaction_date >= date_from)
        if date_to is not None:
            stmt = stmt.where(Transaction.transaction_date <= date_to)
        stmt = stmt.order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
        return list(self._db.scalars(stmt).all())

    def list_paginated(
        self,
        user_id: uuid.UUID,
        *,
        account_id: uuid.UUID | None = None,
        transaction_type: str | None = None,
        status: str | None = None,
        category_id: uuid.UUID | None = None,
        search_query: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        min_amount: Decimal | None = None,
        max_amount: Decimal | None = None,
        sort_by: str = "transaction_date",
        sort_order: str = "desc",
        limit: int = 25,
        offset: int = 0,
    ) -> tuple[list[Transaction], int]:
        stmt = select(Transaction).where(Transaction.user_id == user_id)

        if account_id is not None:
            stmt = stmt.where(Transaction.account_id == account_id)
        if transaction_type is not None:
            stmt = stmt.where(Transaction.transaction_type == transaction_type)
        if status is not None:
            stmt = stmt.where(Transaction.status == status)
        if category_id is not None:
            stmt = stmt.where(Transaction.category_id == category_id)
        if date_from is not None:
            stmt = stmt.where(Transaction.transaction_date >= date_from)
        if date_to is not None:
            stmt = stmt.where(Transaction.transaction_date <= date_to)
        if min_amount is not None:
            stmt = stmt.where(Transaction.amount >= min_amount)
        if max_amount is not None:
            stmt = stmt.where(Transaction.amount <= max_amount)
        if search_query:
            pattern = f"%{search_query.strip()}%"
            stmt = stmt.where(
                or_(
                    Transaction.description.ilike(pattern),
                    Transaction.merchant_name.ilike(pattern),
                    Transaction.notes.ilike(pattern),
                )
            )

        count_stmt = select(func.count()).select_from(stmt.subquery())
        total = int(self._db.scalar(count_stmt) or 0)

        sort_col = {
            "transaction_date": Transaction.transaction_date,
            "amount": Transaction.amount,
            "created_at": Transaction.created_at,
        }.get(sort_by, Transaction.transaction_date)
        order_fn = asc if sort_order == "asc" else desc

        items_stmt = (
            stmt.order_by(order_fn(sort_col), desc(Transaction.created_at))
            .limit(limit)
            .offset(offset)
        )
        return list(self._db.scalars(items_stmt).all()), total

    def list_history(
        self, user_id: uuid.UUID, transaction_id: uuid.UUID
    ) -> list[TransactionHistory]:
        stmt = (
            select(TransactionHistory)
            .where(
                TransactionHistory.user_id == user_id,
                TransactionHistory.transaction_id == transaction_id,
            )
            .order_by(TransactionHistory.changed_at.desc())
        )
        return list(self._db.scalars(stmt).all())
