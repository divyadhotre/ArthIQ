"""Financial transaction creation, transfers, refunds, reversals, search, and audit history."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, DomainValidationError, NotFoundError
from app.core.seed import seed_system_reference_data
from app.models.transactions import Transaction
from app.repositories.account_repo import AccountRepository
from app.repositories.audit_repo import AuditRepository
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.common import TransactionStatus, TransactionType
from app.schemas.transactions import (
    CategoryCreateRequest,
    CategoryResponse,
    TransactionCreateRequest,
    TransactionCreateResponse,
    TransactionHistoryResponse,
    TransactionListResponse,
    TransactionResponse,
    TransactionSummaryResponse,
    TransactionUpdateRequest,
)
from app.services.financial_engine import compute_cashflow_summary


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _to_tx_response(tx: Transaction) -> TransactionResponse:
    return TransactionResponse(
        id=tx.id,
        account_id=tx.account_id,
        counterparty_account_id=tx.counterparty_account_id,
        amount=tx.amount,
        currency=tx.currency,
        transaction_type=tx.transaction_type,
        direction=tx.direction,
        merchant_id=tx.merchant_id,
        merchant_name=tx.merchant_name,
        description=tx.description,
        category_id=tx.category_id,
        transaction_date=_to_utc(tx.transaction_date),
        posting_date=tx.posting_date,
        status=tx.status,
        source=tx.source,
        linked_transaction_id=tx.linked_transaction_id,
        transfer_group_id=tx.transfer_group_id,
        user_confirmed=tx.user_confirmed,
        notes=tx.notes,
        created_at=_to_utc(tx.created_at),
        updated_at=_to_utc(tx.updated_at),
    )


class TransactionService:
    """Enforces ledger invariants, atomic double-leg transfers, refunds, and user isolation."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._accounts = AccountRepository(db)
        self._transactions = TransactionRepository(db)
        self._audit = AuditRepository(db)

    def create_transaction(
        self,
        user_id: uuid.UUID,
        payload: TransactionCreateRequest,
        *,
        idempotency_key: str | None = None,
        request_id: str | None = None,
    ) -> TransactionCreateResponse:
        if idempotency_key:
            existing = self._transactions.get_by_idempotency_key(user_id, idempotency_key)
            if existing is not None:
                paired: TransactionResponse | None = None
                if (
                    existing.transaction_type == TransactionType.TRANSFER.value
                    and existing.linked_transaction_id is not None
                ):
                    linked = self._transactions.get_by_id(user_id, existing.linked_transaction_id)
                    if linked is not None:
                        paired = _to_tx_response(linked)
                return TransactionCreateResponse(
                    transaction=_to_tx_response(existing),
                    paired_transaction=paired,
                )

        # Row-lock primary account to serialize concurrent writes on the same account
        account = self._accounts.get_account(user_id, payload.account_id, for_update=True)
        if account is None:
            raise NotFoundError("Account not found.")
        if account.is_archived:
            raise DomainValidationError("Cannot post transactions to an archived account.")
        if payload.currency != account.currency:
            raise DomainValidationError(
                f"Transaction currency {payload.currency} does not match "
                f"account currency {account.currency}."
            )

        if (
            payload.category_id is not None
            and self._transactions.get_category_for_user(user_id, payload.category_id) is None
        ):
            raise NotFoundError("Transaction category not found.")

        merchant_id: uuid.UUID | None = None
        clean_merchant: str | None = None
        if payload.merchant_name and payload.merchant_name.strip():
            merchant = self._transactions.get_or_create_merchant(
                user_id=user_id, display_name=payload.merchant_name
            )
            merchant_id = merchant.id
            clean_merchant = merchant.display_name

        tx_type = payload.transaction_type
        tx_date = _to_utc(payload.transaction_date)

        if tx_type == TransactionType.TRANSFER:
            return self._create_transfer_pair(
                user_id=user_id,
                source_account_id=account.id,
                source_currency=account.currency,
                payload=payload,
                merchant_id=merchant_id,
                clean_merchant=clean_merchant,
                tx_date=tx_date,
                idempotency_key=idempotency_key,
                request_id=request_id,
            )

        direction = self._resolve_non_transfer_direction(user_id, payload)

        tx = Transaction(
            user_id=user_id,
            account_id=account.id,
            amount=payload.amount,
            currency=payload.currency,
            transaction_type=tx_type.value,
            direction=direction,
            merchant_id=merchant_id,
            merchant_name=clean_merchant,
            description=payload.description.strip(),
            category_id=payload.category_id,
            transaction_date=tx_date,
            posting_date=payload.posting_date,
            status=payload.status.value,
            source=payload.source,
            linked_transaction_id=payload.linked_transaction_id,
            user_confirmed=payload.user_confirmed,
            idempotency_key=idempotency_key,
            notes=payload.notes,
        )
        self._transactions.create(tx)

        if payload.linked_transaction_id is not None and tx_type in (
            TransactionType.REFUND,
            TransactionType.REVERSAL,
        ):
            link_type = "refund_of" if tx_type == TransactionType.REFUND else "reversal_of"
            self._transactions.add_link(
                user_id=user_id,
                source_transaction_id=tx.id,
                target_transaction_id=payload.linked_transaction_id,
                link_type=link_type,
            )

        self._transactions.add_history(
            user_id=user_id,
            transaction_id=tx.id,
            change_type="created",
            changed_fields={
                "transaction_type": tx.transaction_type,
                "direction": tx.direction,
                "amount": str(tx.amount),
                "currency": tx.currency,
                "status": tx.status,
            },
        )
        self._audit.record(
            user_id=user_id,
            action="transaction.created",
            resource_type="transaction",
            resource_id=str(tx.id),
            metadata={"type": tx.transaction_type, "currency": tx.currency},
            request_id=request_id,
        )
        self._db.commit()
        return TransactionCreateResponse(transaction=_to_tx_response(tx))

    def _create_transfer_pair(
        self,
        *,
        user_id: uuid.UUID,
        source_account_id: uuid.UUID,
        source_currency: str,
        payload: TransactionCreateRequest,
        merchant_id: uuid.UUID | None,
        clean_merchant: str | None,
        tx_date: datetime,
        idempotency_key: str | None,
        request_id: str | None,
    ) -> TransactionCreateResponse:
        if payload.counterparty_account_id is None:
            raise DomainValidationError(
                "Transfers require counterparty_account_id.",
                error_code="MISSING_COUNTERPARTY_ACCOUNT",
            )
        if payload.counterparty_account_id == source_account_id:
            raise DomainValidationError(
                "Source and destination accounts must differ for an internal transfer.",
                error_code="SELF_TRANSFER_SAME_ACCOUNT",
            )

        dest = self._accounts.get_account(user_id, payload.counterparty_account_id, for_update=True)
        if dest is None:
            raise NotFoundError("Destination account not found.")
        if dest.is_archived:
            raise DomainValidationError("Cannot transfer into an archived account.")
        if dest.currency != source_currency:
            raise DomainValidationError(
                "Cross-currency transfers are not supported without explicit FX conversion."
            )

        group_id = uuid.uuid4()
        debit_leg = Transaction(
            user_id=user_id,
            account_id=source_account_id,
            counterparty_account_id=dest.id,
            amount=payload.amount,
            currency=source_currency,
            transaction_type="transfer",
            direction="debit",
            merchant_id=merchant_id,
            merchant_name=clean_merchant,
            description=payload.description.strip(),
            category_id=payload.category_id,
            transaction_date=tx_date,
            posting_date=payload.posting_date,
            status=payload.status.value,
            source=payload.source,
            transfer_group_id=group_id,
            user_confirmed=payload.user_confirmed,
            idempotency_key=idempotency_key,
            notes=payload.notes,
        )
        credit_leg = Transaction(
            user_id=user_id,
            account_id=dest.id,
            counterparty_account_id=source_account_id,
            amount=payload.amount,
            currency=dest.currency,
            transaction_type="transfer",
            direction="credit",
            merchant_id=merchant_id,
            merchant_name=clean_merchant,
            description=payload.description.strip(),
            category_id=payload.category_id,
            transaction_date=tx_date,
            posting_date=payload.posting_date,
            status=payload.status.value,
            source=payload.source,
            transfer_group_id=group_id,
            user_confirmed=payload.user_confirmed,
            notes=payload.notes,
        )
        self._transactions.create(debit_leg)
        self._transactions.create(credit_leg)

        debit_leg.linked_transaction_id = credit_leg.id
        credit_leg.linked_transaction_id = debit_leg.id
        self._transactions.add_link(
            user_id=user_id,
            source_transaction_id=debit_leg.id,
            target_transaction_id=credit_leg.id,
            link_type="transfer_pair",
        )
        self._transactions.add_history(
            user_id=user_id,
            transaction_id=debit_leg.id,
            change_type="created",
            changed_fields={"transfer_group_id": str(group_id), "leg": "debit"},
        )
        self._transactions.add_history(
            user_id=user_id,
            transaction_id=credit_leg.id,
            change_type="created",
            changed_fields={"transfer_group_id": str(group_id), "leg": "credit"},
        )
        self._audit.record(
            user_id=user_id,
            action="transaction.transfer.created",
            resource_type="transaction",
            resource_id=str(group_id),
            metadata={"currency": source_currency},
            request_id=request_id,
        )
        self._db.commit()
        return TransactionCreateResponse(
            transaction=_to_tx_response(debit_leg),
            paired_transaction=_to_tx_response(credit_leg),
        )

    def _resolve_non_transfer_direction(
        self, user_id: uuid.UUID, payload: TransactionCreateRequest
    ) -> str:
        tx_type = payload.transaction_type
        if tx_type == TransactionType.INCOME:
            if payload.direction is not None and payload.direction != "credit":
                raise DomainValidationError("Income transactions must have credit direction.")
            return "credit"
        if tx_type == TransactionType.EXPENSE:
            if payload.direction is not None and payload.direction != "debit":
                raise DomainValidationError("Expense transactions must have debit direction.")
            return "debit"
        if tx_type == TransactionType.REFUND:
            if payload.direction is not None and payload.direction != "credit":
                raise DomainValidationError("Refund transactions must have credit direction.")
            if payload.linked_transaction_id is not None:
                orig = self._transactions.get_by_id(user_id, payload.linked_transaction_id)
                if orig is None:
                    raise NotFoundError("Linked original transaction not found.")
                if orig.status == "voided":
                    raise DomainValidationError("Cannot link refund to a voided transaction.")
                if orig.transaction_type != "expense":
                    raise DomainValidationError("Refunds may only link to expense transactions.")
                if orig.currency != payload.currency:
                    raise DomainValidationError("Refund currency must match original transaction.")
                already_refunded = self._transactions.get_refunded_total_for_tx(user_id, orig.id)
                if already_refunded + Decimal(payload.amount) > Decimal(orig.amount):
                    raise DomainValidationError(
                        "Refund exceeds remaining refundable balance of the original expense.",
                        error_code="REFUND_EXCEEDS_ORIGINAL",
                    )
            return "credit"
        if tx_type == TransactionType.REVERSAL:
            if payload.linked_transaction_id is None:
                raise DomainValidationError("Reversals require linked_transaction_id.")
            orig = self._transactions.get_by_id(user_id, payload.linked_transaction_id)
            if orig is None:
                raise NotFoundError("Original transaction for reversal not found.")
            if orig.status == "voided":
                raise DomainValidationError("Cannot reverse a voided transaction.")
            expected = "credit" if orig.direction == "debit" else "debit"
            if payload.direction is not None and payload.direction != expected:
                raise DomainValidationError(
                    f"Reversal direction must be {expected!r} to offset original transaction."
                )
            return expected
        # Adjustment
        return payload.direction or "credit"

    def get_transaction(self, user_id: uuid.UUID, transaction_id: uuid.UUID) -> TransactionResponse:
        tx = self._transactions.get_by_id(user_id, transaction_id)
        if tx is None:
            raise NotFoundError("Transaction not found.")
        return _to_tx_response(tx)

    def list_transactions(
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
    ) -> TransactionListResponse:
        norm_from = _to_utc(date_from) if date_from else None
        norm_to = _to_utc(date_to) if date_to else None
        if norm_from is not None and norm_to is not None and norm_from > norm_to:
            raise DomainValidationError("date_from must be earlier than or equal to date_to.")
        if min_amount is not None and max_amount is not None and min_amount > max_amount:
            raise DomainValidationError("min_amount cannot exceed max_amount.")

        items, total = self._transactions.list_paginated(
            user_id,
            account_id=account_id,
            transaction_type=transaction_type,
            status=status,
            category_id=category_id,
            search_query=search_query,
            date_from=norm_from,
            date_to=norm_to,
            min_amount=min_amount,
            max_amount=max_amount,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=limit,
            offset=offset,
        )
        return TransactionListResponse(
            items=[_to_tx_response(t) for t in items],
            total=total,
            limit=limit,
            offset=offset,
        )

    def update_transaction(
        self,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        payload: TransactionUpdateRequest,
        *,
        request_id: str | None = None,
    ) -> TransactionResponse:
        tx = self._transactions.get_by_id(user_id, transaction_id, for_update=True)
        if tx is None:
            raise NotFoundError("Transaction not found.")
        if tx.status == TransactionStatus.VOIDED.value:
            raise DomainValidationError("Voided transactions cannot be modified.")
        if payload.expected_updated_at is not None:
            server_ts = _to_utc(tx.updated_at)
            expected_ts = _to_utc(payload.expected_updated_at)
            if abs((server_ts - expected_ts).total_seconds()) > 0.001:
                raise ConflictError(
                    "Transaction was updated on the server after your last sync.",
                    error_code="CONFLICT_STALE_UPDATE",
                    details=[
                        {
                            "transaction_id": str(tx.id),
                            "server_updated_at": server_ts.isoformat(),
                            "expected_updated_at": expected_ts.isoformat(),
                        }
                    ],
                )

        diff: dict[str, object] = {}
        if payload.category_id is not None and payload.category_id != tx.category_id:
            if self._transactions.get_category_for_user(user_id, payload.category_id) is None:
                raise NotFoundError("Transaction category not found.")
            prev_cat = tx.category_id
            tx.category_id = payload.category_id
            diff["category_id"] = {
                "old": str(prev_cat) if prev_cat else None,
                "new": str(payload.category_id),
            }
            self._transactions.add_feedback(
                user_id=user_id,
                transaction_id=tx.id,
                previous_category_id=prev_cat,
                corrected_category_id=payload.category_id,
                feedback_reason=payload.reason,
            )

        if payload.merchant_name is not None:
            clean = payload.merchant_name.strip()
            if clean:
                merchant = self._transactions.get_or_create_merchant(
                    user_id=user_id, display_name=clean
                )
                tx.merchant_id = merchant.id
                tx.merchant_name = merchant.display_name
                diff["merchant_name"] = merchant.display_name
        if payload.description is not None:
            tx.description = payload.description.strip()
            diff["description"] = tx.description
        if payload.posting_date is not None:
            tx.posting_date = payload.posting_date
            diff["posting_date"] = str(payload.posting_date)
        if payload.status == TransactionStatus.VOIDED:
            raise DomainValidationError(
                "Use DELETE /api/v1/transactions/{id} to void a transaction."
            )
        if payload.status is not None:
            tx.status = payload.status.value
            diff["status"] = tx.status
        if payload.user_confirmed is not None:
            tx.user_confirmed = payload.user_confirmed
            diff["user_confirmed"] = tx.user_confirmed
        if payload.notes is not None:
            tx.notes = payload.notes
            diff["notes_updated"] = True

        self._transactions.add_history(
            user_id=user_id,
            transaction_id=tx.id,
            change_type="updated",
            changed_fields=diff,
            reason=payload.reason,
        )
        self._audit.record(
            user_id=user_id,
            action="transaction.updated",
            resource_type="transaction",
            resource_id=str(tx.id),
            metadata={"changed_keys": list(diff.keys())},
            request_id=request_id,
        )
        self._db.commit()
        return _to_tx_response(tx)

    def void_transaction(
        self,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        *,
        reason: str | None = None,
        request_id: str | None = None,
    ) -> TransactionResponse:
        """Safe audit-preserving delete: transitions posted transaction to `voided`."""
        tx = self._transactions.get_by_id(user_id, transaction_id, for_update=True)
        if tx is None:
            raise NotFoundError("Transaction not found.")
        if tx.status == TransactionStatus.VOIDED.value:
            return _to_tx_response(tx)

        tx.status = TransactionStatus.VOIDED.value
        self._transactions.add_history(
            user_id=user_id,
            transaction_id=tx.id,
            change_type="voided",
            changed_fields={"status": "voided"},
            reason=reason,
        )

        # If this is one leg of an internal transfer, void the paired leg atomically
        if tx.linked_transaction_id is not None and tx.transaction_type == "transfer":
            paired = self._transactions.get_by_id(
                user_id, tx.linked_transaction_id, for_update=True
            )
            if paired is not None and paired.status != TransactionStatus.VOIDED.value:
                paired.status = TransactionStatus.VOIDED.value
                self._transactions.add_history(
                    user_id=user_id,
                    transaction_id=paired.id,
                    change_type="voided",
                    changed_fields={"status": "voided", "paired_void": str(tx.id)},
                    reason=reason,
                )

        self._audit.record(
            user_id=user_id,
            action="transaction.voided",
            resource_type="transaction",
            resource_id=str(tx.id),
            request_id=request_id,
        )
        self._db.commit()
        return _to_tx_response(tx)

    def get_summary(
        self,
        user_id: uuid.UUID,
        *,
        account_id: uuid.UUID | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
    ) -> TransactionSummaryResponse:
        norm_from = _to_utc(date_from) if date_from else None
        norm_to = _to_utc(date_to) if date_to else None
        if norm_from is not None and norm_to is not None and norm_from > norm_to:
            raise DomainValidationError("date_from must be earlier than or equal to date_to.")

        txs = self._transactions.list_for_user_window(
            user_id,
            account_id=account_id,
            date_from=norm_from,
            date_to=norm_to,
        )
        summary = compute_cashflow_summary(txs)
        return TransactionSummaryResponse(
            currency=summary.currency,
            gross_income=summary.gross_income,
            gross_expense=summary.gross_expense,
            total_refunds=summary.total_refunds,
            net_expense=summary.net_expense,
            net_reversals=summary.net_reversals,
            net_adjustments=summary.net_adjustments,
            internal_transfer_volume=summary.internal_transfer_volume,
            net_cash_flow=summary.net_cash_flow,
            savings_rate_pct=summary.savings_rate_pct,
            transaction_count=summary.transaction_count,
        )

    def list_categories(self, user_id: uuid.UUID) -> list[CategoryResponse]:
        seed_system_reference_data(self._db)
        rows = self._transactions.list_categories_for_user(user_id)
        return [
            CategoryResponse(
                id=c.id,
                slug=c.slug,
                name=c.name,
                kind=c.kind,  # type: ignore[arg-type]
                is_system=c.is_system,
            )
            for c in rows
        ]

    def create_category(
        self, user_id: uuid.UUID, payload: CategoryCreateRequest
    ) -> CategoryResponse:
        seed_system_reference_data(self._db)
        clean_name = payload.name.strip()
        slug = re.sub(r"[^a-z0-9]+", "-", clean_name.lower()).strip("-")
        if not slug:
            raise DomainValidationError("Category name must contain alphanumeric characters.")
        if self._transactions.get_category_by_slug(user_id, slug) is not None:
            raise ConflictError(f"Category '{clean_name}' already exists.")
        cat = self._transactions.create_category(
            user_id=user_id,
            slug=slug,
            name=clean_name,
            kind=payload.kind,
        )
        self._db.commit()
        return CategoryResponse(
            id=cat.id,
            slug=cat.slug,
            name=cat.name,
            kind=cat.kind,  # type: ignore[arg-type]
            is_system=cat.is_system,
        )

    def get_history(
        self, user_id: uuid.UUID, transaction_id: uuid.UUID
    ) -> list[TransactionHistoryResponse]:
        if self._transactions.get_by_id(user_id, transaction_id) is None:
            raise NotFoundError("Transaction not found.")
        rows = self._transactions.list_history(user_id, transaction_id)
        return [
            TransactionHistoryResponse(
                id=r.id,
                change_type=r.change_type,
                changed_fields=r.changed_fields,
                reason=r.reason,
                changed_at=_to_utc(r.changed_at),
            )
            for r in rows
        ]
