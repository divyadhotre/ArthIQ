"""Planning ORM models: budgets, budget categories/periods, savings goals, contributions."""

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
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    CURRENCY_STR,
    MONEY_NUMERIC,
    UUID_TYPE,
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class Budget(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """User budget definition (overall or category-grouped)."""

    __tablename__ = "budgets"
    __table_args__ = (
        CheckConstraint("limit_amount > 0", name="ck_budget_limit_positive"),
        CheckConstraint(
            "alert_threshold_pct >= 1 AND alert_threshold_pct <= 100", name="ck_budget_alert_pct"
        ),
        Index("ix_budgets_user_active", "user_id", "is_active"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    period_type: Mapped[str] = mapped_column(String(24), nullable=False, default="monthly")
    limit_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    alert_threshold_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=80)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class BudgetCategory(Base, UUIDPrimaryKeyMixin):
    """Maps one or more transaction categories to a budget."""

    __tablename__ = "budget_categories"
    __table_args__ = (UniqueConstraint("budget_id", "category_id", name="uq_budget_category"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    budget_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("budgets.id", ondelete="CASCADE"), nullable=False
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("transaction_categories.id", ondelete="CASCADE"), nullable=False
    )


class BudgetPeriod(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Explicit budget evaluation window supporting custom salary/allowance cycles."""

    __tablename__ = "budget_periods"
    __table_args__ = (
        UniqueConstraint("budget_id", "period_start", "period_end", name="uq_budget_period_window"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    budget_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("budgets.id", ondelete="CASCADE"), nullable=False
    )
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    limit_override: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)


class SavingsGoal(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """User savings target with optional linked destination account."""

    __tablename__ = "savings_goals"
    __table_args__ = (
        CheckConstraint("target_amount > 0", name="ck_goal_target_positive"),
        Index("ix_goals_user_status", "user_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    linked_account_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    target_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    target_date: Mapped[date] = mapped_column(Date, nullable=False)
    planned_monthly_contribution: Mapped[Decimal | None] = mapped_column(
        MONEY_NUMERIC, nullable=True
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")


class GoalContribution(Base, UUIDPrimaryKeyMixin):
    """Immutable contribution (or withdrawal) credited toward a savings goal."""

    __tablename__ = "goal_contributions"
    __table_args__ = (Index("ix_goal_contrib_goal", "goal_id", "contributed_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    goal_id: Mapped[uuid.UUID] = mapped_column(
        UUID_TYPE, ForeignKey("savings_goals.id", ondelete="CASCADE"), nullable=False
    )
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID_TYPE, ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    currency: Mapped[str] = mapped_column(CURRENCY_STR, nullable=False, default="INR")
    contributed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
