"""Idempotent seeding for system account types and default Indian personal-finance categories."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.accounts import AccountType
from app.models.transactions import TransactionCategory

SYSTEM_ACCOUNT_TYPES: tuple[tuple[str, str, str], ...] = (
    ("cash", "Cash Wallet", "asset"),
    ("savings", "Savings Bank Account", "asset"),
    ("current", "Current Account", "asset"),
    ("bank", "Bank Account", "asset"),
    ("wallet", "Digital / UPI Wallet", "asset"),
    ("credit_card", "Credit Card", "liability"),
    ("other", "Other Financial Account", "asset"),
)

SYSTEM_CATEGORIES: tuple[tuple[str, str, str], ...] = (
    ("salary-income", "Salary & Stipend", "income"),
    ("allowance-family", "Allowance & Family Support", "income"),
    ("freelance-other-income", "Freelance & Other Income", "income"),
    ("rent-utilities", "Rent & Utilities", "expense"),
    ("groceries-mess", "Groceries & Mess", "expense"),
    ("dining-delivery", "Dining & Food Delivery", "expense"),
    ("transit-fuel", "Transit & Fuel", "expense"),
    ("education-fees", "Education & Loan EMI", "expense"),
    ("healthcare-medical", "Healthcare & Medical", "expense"),
    ("subscriptions-digital", "Subscriptions & Digital", "expense"),
    ("shopping-personal", "Shopping & Personal", "expense"),
    ("internal-transfer", "Internal Transfer", "transfer"),
    ("opening-balance", "Opening Balance & Adjustment", "system"),
)


def seed_system_reference_data(db: Session) -> dict[str, int]:
    """Ensure baseline system account_types and transaction_categories exist idempotently."""
    created_types = 0
    existing_types = {
        row.code
        for row in db.scalars(select(AccountType).where(AccountType.user_id.is_(None))).all()
    }
    for code, label, normal_balance in SYSTEM_ACCOUNT_TYPES:
        if code not in existing_types:
            db.add(
                AccountType(
                    user_id=None,
                    code=code,
                    label=label,
                    normal_balance=normal_balance,
                    is_system=True,
                )
            )
            created_types += 1

    created_categories = 0
    existing_cats = {
        row.slug
        for row in db.scalars(
            select(TransactionCategory).where(TransactionCategory.user_id.is_(None))
        ).all()
    }
    for slug, name, kind in SYSTEM_CATEGORIES:
        if slug not in existing_cats:
            db.add(
                TransactionCategory(
                    user_id=None,
                    slug=slug,
                    name=name,
                    kind=kind,
                    is_system=True,
                )
            )
            created_categories += 1

    db.flush()
    return {"account_types_created": created_types, "categories_created": created_categories}
