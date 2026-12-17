"""Account management and balance derivation service."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, DomainValidationError, NotFoundError
from app.core.seed import seed_system_reference_data
from app.models.accounts import Account
from app.models.transactions import Transaction
from app.repositories.account_repo import AccountRepository
from app.repositories.audit_repo import AuditRepository
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.accounts import (
    AccountBalanceResponse,
    AccountCreateRequest,
    AccountListResponse,
    AccountResponse,
    AccountUpdateRequest,
)
from app.services.financial_engine import compute_account_balances


class AccountService:
    """Enforces ownership, account-type resolution, and opening-balance ledger entries."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._accounts = AccountRepository(db)
        self._transactions = TransactionRepository(db)
        self._audit = AuditRepository(db)

    def create_account(
        self,
        user_id: uuid.UUID,
        payload: AccountCreateRequest,
        *,
        request_id: str | None = None,
    ) -> AccountResponse:
        seed_system_reference_data(self._db)
        name = payload.name.strip()
        if self._accounts.get_by_name(user_id, name) is not None:
            raise ConflictError(f"Account '{name}' already exists.", error_code="ACCOUNT_EXISTS")

        account_type = self._accounts.get_account_type_by_code(user_id, payload.account_type_code)
        if account_type is None:
            if not payload.custom_account_type_label:
                raise DomainValidationError(
                    f"Unknown account_type_code {payload.account_type_code!r}; "
                    "provide custom_account_type_label to register a custom account type."
                )
            account_type = self._accounts.get_or_create_custom_account_type(
                user_id=user_id,
                code=payload.account_type_code,
                label=payload.custom_account_type_label,
                normal_balance=payload.custom_normal_balance,
            )

        opening_date = payload.opening_balance_date or datetime.now(UTC).date()
        account = self._accounts.create_account(
            user_id=user_id,
            account_type_id=account_type.id,
            name=name,
            currency=payload.currency,
            opening_balance=payload.opening_balance,
            opening_balance_date=opening_date,
            institution_name=payload.institution_name.strip() if payload.institution_name else None,
            masked_number=payload.masked_number.strip() if payload.masked_number else None,
            credit_limit=payload.credit_limit,
            notes=payload.notes,
        )
        account.account_type = account_type

        # Opening balance is recorded as an explicit immutable ledger entry for 100% transaction-derived balances
        if payload.opening_balance != Decimal("0.0000"):
            direction = "credit" if payload.opening_balance > Decimal("0") else "debit"
            opening_tx = Transaction(
                user_id=user_id,
                account_id=account.id,
                amount=abs(payload.opening_balance),
                currency=account.currency,
                transaction_type="adjustment",
                direction=direction,
                description=f"Opening balance for {account.name}",
                transaction_date=datetime.combine(opening_date, time.min, tzinfo=UTC),
                posting_date=opening_date,
                status="posted",
                source="opening_balance",
                user_confirmed=True,
            )
            self._transactions.create(opening_tx)

        self._audit.record(
            user_id=user_id,
            action="account.created",
            resource_type="account",
            resource_id=str(account.id),
            metadata={"account_type": account_type.code, "currency": account.currency},
            request_id=request_id,
        )
        self._db.commit()
        return self._build_account_response(user_id, account)

    def list_accounts(
        self, user_id: uuid.UUID, *, include_archived: bool = False
    ) -> AccountListResponse:
        accounts = self._accounts.list_accounts(user_id, include_archived=include_archived)
        items = [self._build_account_response(user_id, acct) for acct in accounts]
        return AccountListResponse(items=items, total=len(items))

    def get_account(self, user_id: uuid.UUID, account_id: uuid.UUID) -> AccountResponse:
        account = self._accounts.get_account(user_id, account_id)
        if account is None:
            raise NotFoundError("Account not found.")
        return self._build_account_response(user_id, account)

    def update_account(
        self,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
        payload: AccountUpdateRequest,
        *,
        request_id: str | None = None,
    ) -> AccountResponse:
        account = self._accounts.get_account(user_id, account_id, for_update=True)
        if account is None:
            raise NotFoundError("Account not found.")

        changed: list[str] = []
        if payload.name is not None:
            new_name = payload.name.strip()
            existing = self._accounts.get_by_name(user_id, new_name)
            if existing is not None and existing.id != account.id:
                raise ConflictError(f"Account '{new_name}' already exists.")
            account.name = new_name
            changed.append("name")
        if payload.institution_name is not None:
            account.institution_name = payload.institution_name.strip()
            changed.append("institution_name")
        if payload.masked_number is not None:
            account.masked_number = payload.masked_number.strip()
            changed.append("masked_number")
        if payload.credit_limit is not None:
            account.credit_limit = payload.credit_limit
            changed.append("credit_limit")
        if payload.notes is not None:
            account.notes = payload.notes
            changed.append("notes")

        self._audit.record(
            user_id=user_id,
            action="account.updated",
            resource_type="account",
            resource_id=str(account.id),
            metadata={"changed_fields": changed},
            request_id=request_id,
        )
        self._db.commit()
        return self._build_account_response(user_id, account)

    def archive_account(
        self,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> AccountResponse:
        account = self._accounts.get_account(user_id, account_id, for_update=True)
        if account is None:
            raise NotFoundError("Account not found.")
        self._accounts.archive_account(account)
        self._audit.record(
            user_id=user_id,
            action="account.archived",
            resource_type="account",
            resource_id=str(account.id),
            request_id=request_id,
        )
        self._db.commit()
        return self._build_account_response(user_id, account)

    def _build_account_response(self, user_id: uuid.UUID, account: Account) -> AccountResponse:
        txs = self._transactions.list_for_account(user_id, account.id)
        breakdown = compute_account_balances(
            txs,
            currency=account.currency,
            normal_balance=account.account_type.normal_balance,
            credit_limit=account.credit_limit,
        )
        return AccountResponse(
            id=account.id,
            name=account.name,
            account_type_code=account.account_type.code,
            account_type_label=account.account_type.label,
            normal_balance=account.account_type.normal_balance,
            currency=account.currency,
            opening_balance=account.opening_balance,
            opening_balance_date=account.opening_balance_date,
            institution_name=account.institution_name,
            masked_number=account.masked_number,
            credit_limit=account.credit_limit,
            notes=account.notes,
            is_archived=account.is_archived,
            archived_at=account.archived_at,
            created_at=account.created_at,
            updated_at=account.updated_at,
            balances=AccountBalanceResponse(
                currency=breakdown.currency,
                ledger_balance=breakdown.ledger_balance,
                available_balance=breakdown.available_balance,
                reconciled_balance=breakdown.reconciled_balance,
                pending_debits=breakdown.pending_debits,
                pending_credits=breakdown.pending_credits,
            ),
        )
