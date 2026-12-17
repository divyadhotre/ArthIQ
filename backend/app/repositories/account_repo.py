"""User-isolated repository for financial accounts and account types."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.accounts import Account, AccountType


class AccountRepository:
    """Enforces authenticated user_id isolation on every account query."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_account_type_by_code(self, user_id: uuid.UUID, code: str) -> AccountType | None:
        normalized = code.strip().lower()
        stmt = (
            select(AccountType)
            .where(
                AccountType.code == normalized,
                or_(AccountType.user_id.is_(None), AccountType.user_id == user_id),
            )
            .order_by(AccountType.user_id.desc())
        )
        return self._db.scalar(stmt)

    def get_or_create_custom_account_type(
        self, *, user_id: uuid.UUID, code: str, label: str, normal_balance: str = "asset"
    ) -> AccountType:
        existing = self.get_account_type_by_code(user_id, code)
        if existing is not None:
            return existing
        custom = AccountType(
            user_id=user_id,
            code=code.strip().lower(),
            label=label.strip(),
            normal_balance=normal_balance,
            is_system=False,
        )
        self._db.add(custom)
        self._db.flush()
        return custom

    def list_accounts(
        self, user_id: uuid.UUID, *, include_archived: bool = False
    ) -> list[Account]:
        stmt = (
            select(Account)
            .options(selectinload(Account.account_type))
            .where(Account.user_id == user_id)
        )
        if not include_archived:
            stmt = stmt.where(Account.is_archived.is_(False))
        stmt = stmt.order_by(Account.created_at.asc())
        return list(self._db.scalars(stmt).all())

    def get_account(
        self, user_id: uuid.UUID, account_id: uuid.UUID, *, for_update: bool = False
    ) -> Account | None:
        stmt = (
            select(Account)
            .options(selectinload(Account.account_type))
            .where(Account.id == account_id, Account.user_id == user_id)
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def get_by_name(self, user_id: uuid.UUID, name: str) -> Account | None:
        stmt = select(Account).where(Account.user_id == user_id, Account.name == name)
        return self._db.scalar(stmt)

    def create_account(
        self,
        *,
        user_id: uuid.UUID,
        account_type_id: uuid.UUID,
        name: str,
        currency: str,
        opening_balance: Decimal,
        opening_balance_date: date,
        institution_name: str | None = None,
        masked_number: str | None = None,
        credit_limit: Decimal | None = None,
        notes: str | None = None,
    ) -> Account:
        account = Account(
            user_id=user_id,
            account_type_id=account_type_id,
            name=name,
            currency=currency,
            opening_balance=opening_balance,
            opening_balance_date=opening_balance_date,
            institution_name=institution_name,
            masked_number=masked_number,
            credit_limit=credit_limit,
            notes=notes,
        )
        self._db.add(account)
        self._db.flush()
        return account

    def archive_account(self, account: Account) -> Account:
        account.is_archived = True
        account.archived_at = datetime.now(UTC)
        self._db.flush()
        return account
