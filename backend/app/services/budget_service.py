"""Budget management and active-cycle Decimal spending calculation service."""

from __future__ import annotations

import calendar
import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.models.planning import Budget
from app.repositories.audit_repo import AuditRepository
from app.repositories.budget_repo import BudgetRepository
from app.repositories.transaction_repo import TransactionRepository
from app.repositories.user_repo import UserRepository
from app.schemas.budgets import (
    BudgetCreateRequest,
    BudgetListResponse,
    BudgetResponse,
    BudgetUpdateRequest,
)


def resolve_active_period(period_type: str, cycle_start_day: int, today: date) -> tuple[date, date]:
    """Compute inclusive start and end dates for the user's current budget window."""
    if period_type == "weekly":
        start = today - timedelta(days=today.weekday())
        end = start + timedelta(days=6)
        return start, end

    anchor_day = min(max(cycle_start_day, 1), 28)
    if today.day >= anchor_day:
        year, month = today.year, today.month
    else:
        first_of_month = today.replace(day=1)
        prev_month_last = first_of_month - timedelta(days=1)
        year, month = prev_month_last.year, prev_month_last.month

    start = date(year, month, anchor_day)
    if anchor_day == 1:
        last_day = calendar.monthrange(year, month)[1]
        end = date(year, month, last_day)
    else:
        next_month = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
        next_cycle_start = date(
            next_month.year,
            next_month.month,
            min(anchor_day, calendar.monthrange(next_month.year, next_month.month)[1]),
        )
        end = next_cycle_start - timedelta(days=1)
    return start, end


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


class BudgetService:
    """User-isolated budget CRUD and deterministic active-cycle expenditure math."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._budgets = BudgetRepository(db)
        self._txs = TransactionRepository(db)
        self._users = UserRepository(db)
        self._audit = AuditRepository(db)

    def _validate_categories(self, user_id: uuid.UUID, category_ids: list[uuid.UUID]) -> None:
        for cat_id in category_ids:
            if self._txs.get_category_for_user(user_id, cat_id) is None:
                raise NotFoundError(f"Transaction category {cat_id} not found.")

    def _cycle_day(self, user_id: uuid.UUID) -> int:
        user = self._users.get_by_id(user_id)
        if user and user.profile:
            return user.profile.cycle_start_day
        return 1

    def _hydrate(
        self,
        user_id: uuid.UUID,
        budget: Budget,
        *,
        cycle_start_day: int,
        as_of_date: date | None = None,
    ) -> BudgetResponse:
        today = as_of_date or datetime.now(UTC).date()
        period_start, period_end = resolve_active_period(budget.period_type, cycle_start_day, today)
        category_ids = self._budgets.get_category_ids(user_id, budget.id)

        win_start = datetime.combine(period_start, time.min, tzinfo=UTC)
        win_end = datetime.combine(period_end, time.max, tzinfo=UTC)
        txs = self._budgets.list_cycle_transactions(
            user_id,
            currency=budget.currency,
            window_start=win_start,
            window_end=win_end,
            category_ids=category_ids or None,
        )

        # Exact Decimal spend calculation: posted expenses minus linked/category refunds
        gross_exp = Decimal("0.0000")
        refunds = Decimal("0.0000")
        for tx in txs:
            if tx.transaction_type == "expense":
                gross_exp += Decimal(tx.amount)
            elif tx.transaction_type == "refund":
                refunds += Decimal(tx.amount)

        spent = max(Decimal("0.0000"), gross_exp - refunds)
        limit_amt = Decimal(budget.limit_amount)
        remaining = limit_amt - spent
        util_pct = (
            ((spent / limit_amt) * Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if limit_amt > Decimal("0")
            else Decimal("0.00")
        )
        return BudgetResponse(
            id=budget.id,
            name=budget.name,
            period_type=budget.period_type,
            limit_amount=limit_amt,
            currency=budget.currency,
            alert_threshold_pct=budget.alert_threshold_pct,
            is_active=budget.is_active,
            category_ids=category_ids,
            period_start=period_start,
            period_end=period_end,
            spent_amount=spent,
            remaining_amount=remaining,
            utilization_pct=util_pct,
            is_alert_triggered=util_pct >= Decimal(budget.alert_threshold_pct),
            is_exceeded=spent > limit_amt,
            created_at=_to_utc(budget.created_at),
            updated_at=_to_utc(budget.updated_at),
        )

    def list_budgets(
        self, user_id: uuid.UUID, *, include_inactive: bool = False
    ) -> BudgetListResponse:
        cycle_day = self._cycle_day(user_id)
        rows = self._budgets.list_budgets(user_id, include_inactive=include_inactive)
        items = [self._hydrate(user_id, b, cycle_start_day=cycle_day) for b in rows]
        return BudgetListResponse(items=items, total=len(items))

    def get_budget(self, user_id: uuid.UUID, budget_id: uuid.UUID) -> BudgetResponse:
        budget = self._budgets.get_budget(user_id, budget_id)
        if budget is None:
            raise NotFoundError("Budget not found.")
        return self._hydrate(user_id, budget, cycle_start_day=self._cycle_day(user_id))

    def create_budget(
        self,
        user_id: uuid.UUID,
        payload: BudgetCreateRequest,
        *,
        request_id: str | None = None,
    ) -> BudgetResponse:
        if payload.category_ids:
            self._validate_categories(user_id, payload.category_ids)

        budget = self._budgets.create_budget(
            user_id=user_id,
            name=payload.name.strip(),
            period_type=payload.period_type,
            limit_amount=Decimal(payload.limit_amount),
            currency=payload.currency,
            alert_threshold_pct=payload.alert_threshold_pct,
        )
        if payload.category_ids:
            self._budgets.replace_categories(user_id, budget.id, payload.category_ids)

        self._audit.record(
            user_id=user_id,
            action="budget.created",
            resource_type="budget",
            resource_id=str(budget.id),
            metadata={"currency": budget.currency, "period_type": budget.period_type},
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, budget, cycle_start_day=self._cycle_day(user_id))

    def update_budget(
        self,
        user_id: uuid.UUID,
        budget_id: uuid.UUID,
        payload: BudgetUpdateRequest,
        *,
        request_id: str | None = None,
    ) -> BudgetResponse:
        budget = self._budgets.get_budget(user_id, budget_id, for_update=True)
        if budget is None:
            raise NotFoundError("Budget not found.")

        if payload.name is not None:
            budget.name = payload.name.strip()
        if payload.limit_amount is not None:
            budget.limit_amount = Decimal(payload.limit_amount)
        if payload.alert_threshold_pct is not None:
            budget.alert_threshold_pct = payload.alert_threshold_pct
        if payload.is_active is not None:
            budget.is_active = payload.is_active
        if payload.category_ids is not None:
            self._validate_categories(user_id, payload.category_ids)
            self._budgets.replace_categories(user_id, budget.id, payload.category_ids)

        self._audit.record(
            user_id=user_id,
            action="budget.updated",
            resource_type="budget",
            resource_id=str(budget.id),
            metadata={"is_active": budget.is_active},
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, budget, cycle_start_day=self._cycle_day(user_id))

    def archive_budget(
        self,
        user_id: uuid.UUID,
        budget_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> BudgetResponse:
        budget = self._budgets.get_budget(user_id, budget_id, for_update=True)
        if budget is None:
            raise NotFoundError("Budget not found.")
        budget.is_active = False
        self._audit.record(
            user_id=user_id,
            action="budget.archived",
            resource_type="budget",
            resource_id=str(budget.id),
            request_id=request_id,
        )
        self._db.commit()
        return self._hydrate(user_id, budget, cycle_start_day=self._cycle_day(user_id))
