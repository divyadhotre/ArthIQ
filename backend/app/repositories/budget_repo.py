"""Repository for user-scoped budgets and category mappings."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.planning import Budget, BudgetCategory
from app.models.transactions import Transaction


class BudgetRepository:
    """Strict user-isolated data access for budgets and cycle spend."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_budgets(self, user_id: uuid.UUID, *, include_inactive: bool = False) -> list[Budget]:
        stmt = select(Budget).where(Budget.user_id == user_id)
        if not include_inactive:
            stmt = stmt.where(Budget.is_active.is_(True))
        stmt = stmt.order_by(Budget.created_at.desc())
        return list(self._db.scalars(stmt).all())

    def get_budget(
        self,
        user_id: uuid.UUID,
        budget_id: uuid.UUID,
        *,
        for_update: bool = False,
    ) -> Budget | None:
        stmt = select(Budget).where(Budget.id == budget_id, Budget.user_id == user_id)
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def create_budget(
        self,
        *,
        user_id: uuid.UUID,
        name: str,
        period_type: str,
        limit_amount: Decimal,
        currency: str,
        alert_threshold_pct: int,
    ) -> Budget:
        budget = Budget(
            user_id=user_id,
            name=name,
            period_type=period_type,
            limit_amount=limit_amount,
            currency=currency,
            alert_threshold_pct=alert_threshold_pct,
            is_active=True,
        )
        self._db.add(budget)
        self._db.flush()
        return budget

    def get_category_ids(self, user_id: uuid.UUID, budget_id: uuid.UUID) -> list[uuid.UUID]:
        stmt = select(BudgetCategory.category_id).where(
            BudgetCategory.user_id == user_id,
            BudgetCategory.budget_id == budget_id,
        )
        return list(self._db.scalars(stmt).all())

    def replace_categories(
        self, user_id: uuid.UUID, budget_id: uuid.UUID, category_ids: list[uuid.UUID]
    ) -> None:
        self._db.execute(
            delete(BudgetCategory).where(
                BudgetCategory.user_id == user_id,
                BudgetCategory.budget_id == budget_id,
            )
        )
        for cat_id in dict.fromkeys(category_ids):
            self._db.add(
                BudgetCategory(
                    user_id=user_id,
                    budget_id=budget_id,
                    category_id=cat_id,
                )
            )
        self._db.flush()

    def list_cycle_transactions(
        self,
        user_id: uuid.UUID,
        *,
        currency: str,
        window_start: datetime,
        window_end: datetime,
        category_ids: list[uuid.UUID] | None = None,
    ) -> list[Transaction]:
        stmt = select(Transaction).where(
            Transaction.user_id == user_id,
            Transaction.currency == currency,
            Transaction.status.in_(("posted", "reconciled")),
            Transaction.transaction_type.in_(("expense", "refund")),
            Transaction.transaction_date >= window_start,
            Transaction.transaction_date <= window_end,
        )
        if category_ids:
            stmt = stmt.where(Transaction.category_id.in_(category_ids))
        return list(self._db.scalars(stmt).all())
