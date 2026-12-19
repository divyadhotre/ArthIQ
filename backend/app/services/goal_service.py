"""Savings Goal service computing exact Decimal goal progress without ledger side effects."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.core.exceptions import DomainValidationError, NotFoundError
from app.models.planning import SavingsGoal
from app.repositories.account_repo import AccountRepository
from app.repositories.audit_repo import AuditRepository
from app.repositories.goal_repo import GoalRepository
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.goals import (
    GoalContributionCreateRequest,
    GoalContributionResponse,
    GoalCreateRequest,
    GoalListResponse,
    GoalResponse,
    GoalUpdateRequest,
)


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _q4(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class GoalService:
    """User-isolated savings goal management and earmarked contribution tracking."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._goals = GoalRepository(db)
        self._accounts = AccountRepository(db)
        self._txs = TransactionRepository(db)
        self._audit = AuditRepository(db)

    def _hydrate(self, user_id: uuid.UUID, goal: SavingsGoal) -> GoalResponse:
        contribs = self._goals.list_contributions(user_id, goal.id)
        contributed = max(
            Decimal("0.0000"),
            sum((Decimal(c.amount) for c in contribs), Decimal("0.0000")),
        )
        target = Decimal(goal.target_amount)
        remaining = max(Decimal("0.0000"), target - contributed)
        pct = (
            min(Decimal("100.00"), _q2((contributed / target) * Decimal("100")))
            if target > Decimal("0")
            else Decimal("0.00")
        )
        today: date = datetime.now(UTC).date()
        days_remaining = max(0, (goal.target_date - today).days)
        months_left = max(1, math.ceil(days_remaining / 30)) if days_remaining > 0 else 1
        req_monthly = (
            _q4(remaining / Decimal(months_left)) if remaining > Decimal("0") else Decimal("0.0000")
        )

        return GoalResponse(
            id=goal.id,
            name=goal.name,
            linked_account_id=goal.linked_account_id,
            target_amount=_q4(target),
            contributed_amount=_q4(contributed),
            remaining_amount=_q4(remaining),
            progress_pct=pct,
            required_monthly_saving=req_monthly,
            days_remaining=days_remaining,
            currency=goal.currency,
            target_date=goal.target_date,
            planned_monthly_contribution=(
                _q4(Decimal(goal.planned_monthly_contribution))
                if goal.planned_monthly_contribution is not None
                else None
            ),
            status=goal.status,
            contributions_count=len(contribs),
            recent_contributions=[
                GoalContributionResponse(
                    id=c.id,
                    goal_id=c.goal_id,
                    transaction_id=c.transaction_id,
                    amount=_q4(Decimal(c.amount)),
                    currency=c.currency,
                    contributed_at=_to_utc(c.contributed_at),
                )
                for c in contribs[:10]
            ],
            created_at=_to_utc(goal.created_at),
            updated_at=_to_utc(goal.updated_at),
        )

    def _validate_links(
        self,
        user_id: uuid.UUID,
        *,
        linked_account_id: uuid.UUID | None = None,
        transaction_id: uuid.UUID | None = None,
    ) -> None:
        if (
            linked_account_id is not None
            and self._accounts.get_account(user_id, linked_account_id) is None
        ):
            raise NotFoundError("Linked account not found.")
        if transaction_id is not None and self._txs.get_by_id(user_id, transaction_id) is None:
            raise NotFoundError("Linked transaction not found.")

    def list_goals(self, user_id: uuid.UUID, *, include_archived: bool = False) -> GoalListResponse:
        rows = self._goals.list_goals(user_id, include_archived=include_archived)
        items = [self._hydrate(user_id, g) for g in rows]
        total_target = _q4(sum((Decimal(i.target_amount) for i in items), Decimal("0.0000")))
        total_contributed = _q4(
            sum((Decimal(i.contributed_amount) for i in items), Decimal("0.0000"))
        )
        return GoalListResponse(
            items=items,
            total=len(items),
            total_target_amount=total_target,
            total_contributed_amount=total_contributed,
        )

    def get_goal(self, user_id: uuid.UUID, goal_id: uuid.UUID) -> GoalResponse:
        goal = self._goals.get_goal(user_id, goal_id)
        if goal is None:
            raise NotFoundError("Savings goal not found.")
        return self._hydrate(user_id, goal)

    def create_goal(
        self,
        user_id: uuid.UUID,
        payload: GoalCreateRequest,
        *,
        request_id: str | None = None,
    ) -> GoalResponse:
        self._validate_links(user_id, linked_account_id=payload.linked_account_id)
        goal = self._goals.create_goal(
            user_id=user_id,
            name=payload.name.strip(),
            target_amount=Decimal(payload.target_amount),
            currency=payload.currency,
            target_date=payload.target_date,
            planned_monthly_contribution=(
                Decimal(payload.planned_monthly_contribution)
                if payload.planned_monthly_contribution is not None
                else None
            ),
            linked_account_id=payload.linked_account_id,
        )
        self._audit.record(
            user_id=user_id,
            action="goal.created",
            resource_type="savings_goal",
            resource_id=str(goal.id),
            metadata={"currency": goal.currency, "target_date": str(goal.target_date)},
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, goal)

    def update_goal(
        self,
        user_id: uuid.UUID,
        goal_id: uuid.UUID,
        payload: GoalUpdateRequest,
        *,
        request_id: str | None = None,
    ) -> GoalResponse:
        goal = self._goals.get_goal(user_id, goal_id, for_update=True)
        if goal is None:
            raise NotFoundError("Savings goal not found.")
        if payload.linked_account_id is not None:
            self._validate_links(user_id, linked_account_id=payload.linked_account_id)
            goal.linked_account_id = payload.linked_account_id
        if payload.name is not None:
            goal.name = payload.name.strip()
        if payload.target_amount is not None:
            goal.target_amount = Decimal(payload.target_amount)
        if payload.target_date is not None:
            goal.target_date = payload.target_date
        if payload.planned_monthly_contribution is not None:
            goal.planned_monthly_contribution = Decimal(payload.planned_monthly_contribution)
        if payload.status is not None:
            goal.status = payload.status

        self._audit.record(
            user_id=user_id,
            action="goal.updated",
            resource_type="savings_goal",
            resource_id=str(goal.id),
            metadata={"status": goal.status},
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, goal)

    def archive_goal(
        self,
        user_id: uuid.UUID,
        goal_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> GoalResponse:
        goal = self._goals.get_goal(user_id, goal_id, for_update=True)
        if goal is None:
            raise NotFoundError("Savings goal not found.")
        goal.status = "archived"
        self._audit.record(
            user_id=user_id,
            action="goal.archived",
            resource_type="savings_goal",
            resource_id=str(goal.id),
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, goal)

    def add_contribution(
        self,
        user_id: uuid.UUID,
        goal_id: uuid.UUID,
        payload: GoalContributionCreateRequest,
        *,
        request_id: str | None = None,
    ) -> GoalResponse:
        goal = self._goals.get_goal(user_id, goal_id, for_update=True)
        if goal is None:
            raise NotFoundError("Savings goal not found.")
        if goal.status == "archived":
            raise DomainValidationError(
                "Cannot record contributions against an archived goal.",
                error_code="GOAL_ARCHIVED",
            )
        self._validate_links(user_id, transaction_id=payload.transaction_id)

        existing = self._goals.list_contributions(user_id, goal.id)
        current_total = sum((Decimal(c.amount) for c in existing), Decimal("0.0000"))

        delta = Decimal(payload.amount)
        if payload.direction == "withdrawal":
            if delta > current_total:
                raise DomainValidationError(
                    "Withdrawal exceeds total contributed savings for this goal.",
                    error_code="GOAL_INSUFFICIENT_PROGRESS",
                )
            delta = -delta

        self._goals.add_contribution(
            user_id=user_id,
            goal_id=goal.id,
            amount=delta,
            currency=goal.currency,
            transaction_id=payload.transaction_id,
            contributed_at=_to_utc(payload.contributed_at) if payload.contributed_at else None,
        )
        new_total = current_total + delta
        if new_total >= Decimal(goal.target_amount) and goal.status == "active":
            goal.status = "completed"
        elif new_total < Decimal(goal.target_amount) and goal.status == "completed":
            goal.status = "active"

        self._audit.record(
            user_id=user_id,
            action="goal.contribution_recorded",
            resource_type="savings_goal",
            resource_id=str(goal.id),
            metadata={"direction": payload.direction, "currency": goal.currency},
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, goal)
