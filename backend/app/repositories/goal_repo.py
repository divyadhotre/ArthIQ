"""Repository for user-isolated Savings Goals and contributions."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.planning import GoalContribution, SavingsGoal


class GoalRepository:
    """Strict user-scoped data access for savings goals and goal contributions."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_goals(
        self, user_id: uuid.UUID, *, include_archived: bool = False
    ) -> list[SavingsGoal]:
        stmt = select(SavingsGoal).where(SavingsGoal.user_id == user_id)
        if not include_archived:
            stmt = stmt.where(SavingsGoal.status != "archived")
        stmt = stmt.order_by(SavingsGoal.target_date.asc(), SavingsGoal.created_at.desc())
        return list(self._db.scalars(stmt).all())

    def get_goal(
        self,
        user_id: uuid.UUID,
        goal_id: uuid.UUID,
        *,
        for_update: bool = False,
    ) -> SavingsGoal | None:
        stmt = select(SavingsGoal).where(SavingsGoal.id == goal_id, SavingsGoal.user_id == user_id)
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def create_goal(
        self,
        *,
        user_id: uuid.UUID,
        name: str,
        target_amount: Decimal,
        currency: str,
        target_date: date,
        planned_monthly_contribution: Decimal | None,
        linked_account_id: uuid.UUID | None,
    ) -> SavingsGoal:
        goal = SavingsGoal(
            user_id=user_id,
            name=name,
            target_amount=target_amount,
            currency=currency,
            target_date=target_date,
            planned_monthly_contribution=planned_monthly_contribution,
            linked_account_id=linked_account_id,
            status="active",
        )
        self._db.add(goal)
        self._db.flush()
        return goal

    def list_contributions(self, user_id: uuid.UUID, goal_id: uuid.UUID) -> list[GoalContribution]:
        stmt = (
            select(GoalContribution)
            .where(GoalContribution.user_id == user_id, GoalContribution.goal_id == goal_id)
            .order_by(GoalContribution.contributed_at.desc())
        )
        return list(self._db.scalars(stmt).all())

    def add_contribution(
        self,
        *,
        user_id: uuid.UUID,
        goal_id: uuid.UUID,
        amount: Decimal,
        currency: str,
        transaction_id: uuid.UUID | None,
        contributed_at: datetime | None,
    ) -> GoalContribution:
        kwargs: dict[str, object] = {
            "user_id": user_id,
            "goal_id": goal_id,
            "amount": amount,
            "currency": currency,
            "transaction_id": transaction_id,
        }
        if contributed_at is not None:
            kwargs["contributed_at"] = contributed_at
        row = GoalContribution(**kwargs)
        self._db.add(row)
        self._db.flush()
        return row
