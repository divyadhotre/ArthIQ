"""Real PostgreSQL tests: constraints, NUMERIC(19,4), concurrent writes & full API flow."""

from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from app.core.config import Settings
from app.core.database import create_session_factory, get_db
from app.main import create_app
from app.models.accounts import Account, AccountType
from app.models.identity import User
from app.models.transactions import Transaction
from app.schemas.accounts import AccountCreateRequest
from app.schemas.common import TransactionType
from app.schemas.transactions import TransactionCreateRequest
from app.services.account_service import AccountService
from app.services.transaction_service import TransactionService
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError


def test_postgres_numeric_precision_and_constraints(pg_engine: Engine) -> None:
    factory = create_session_factory(pg_engine)

    with factory() as db:
        col_meta = db.execute(
            text(
                "SELECT data_type, numeric_precision, numeric_scale "
                "FROM information_schema.columns "
                "WHERE table_name = 'transactions' AND column_name = 'amount'"
            )
        ).one()
        assert col_meta[0] == "numeric"
        assert col_meta[1] == 19
        assert col_meta[2] == 4

        user = User(email="pg_constraints@example.in", password_hash="$argon2id$test")
        db.add(user)
        db.flush()

        acct_type = db.query(AccountType).filter(AccountType.code == "savings").one()
        acct = Account(
            user_id=user.id,
            account_type_id=acct_type.id,
            name="PG Bank",
            currency="INR",
            opening_balance=Decimal("1000.0000"),
            opening_balance_date=date(2026, 12, 1),
        )
        db.add(acct)
        db.flush()

        # Exact 4-decimal storage
        valid_tx = Transaction(
            user_id=user.id,
            account_id=acct.id,
            amount=Decimal("123456789012.3456"),
            currency="INR",
            transaction_type="income",
            direction="credit",
            description="High precision INR amount",
            transaction_date=datetime.now(UTC),
        )
        db.add(valid_tx)
        db.commit()

        # Check constraint: amount <= 0 rejected by PostgreSQL
        bad_amt = Transaction(
            user_id=user.id,
            account_id=acct.id,
            amount=Decimal("0.0000"),
            currency="INR",
            transaction_type="expense",
            direction="debit",
            description="Zero amount",
            transaction_date=datetime.now(UTC),
        )
        db.add(bad_amt)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Foreign key ON DELETE RESTRICT blocks hard-deleting an account with transactions
        db.delete(acct)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_postgres_concurrent_financial_writes_preserve_exact_balance(pg_engine: Engine) -> None:
    factory = create_session_factory(pg_engine)
    with factory() as db:
        user = User(email="pg_concurrent@example.in", password_hash="$argon2id$test")
        db.add(user)
        db.commit()
        user_id = user.id

        acct = AccountService(db).create_account(
            user_id,
            AccountCreateRequest(
                name="Concurrent Wallet",
                account_type_code="wallet",
                opening_balance="10000.0000",  # type: ignore[arg-type]
                opening_balance_date=date(2026, 12, 1),
            ),
        )
        account_id = acct.id

    def _post_expense(idx: int) -> str:
        with factory() as thread_db:
            svc = TransactionService(thread_db)
            created = svc.create_transaction(
                user_id,
                TransactionCreateRequest(
                    account_id=account_id,
                    amount="125.2500",  # type: ignore[arg-type]
                    currency="INR",
                    transaction_type=TransactionType.EXPENSE,
                    description=f"Concurrent debit {idx}",
                    transaction_date=datetime(2026, 12, 15, 10, 0, tzinfo=UTC),
                ),
                idempotency_key=f"concurrent-{uuid.uuid4()}",
            )
            return str(created.transaction.id)

    with ThreadPoolExecutor(max_workers=8) as pool:
        ids = list(pool.map(_post_expense, range(16)))
    assert len(set(ids)) == 16

    with factory() as verify_db:
        final_acct = AccountService(verify_db).get_account(user_id, account_id)
        # 10000.0000 - (16 * 125.2500) = 10000.0000 - 2004.0000 = 7996.0000
        assert final_acct.balances.ledger_balance == Decimal("7996.0000")


def test_postgres_end_to_end_api_workflow(pg_engine: Engine) -> None:
    factory = create_session_factory(pg_engine)
    settings = Settings(
        app_env="test",
        app_debug=False,
        jwt_secret_key="pg_integration_secret_key_at_least_32_characters",
    )
    app = create_app(settings=settings)

    def _override_db():
        s = factory()
        try:
            yield s
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app) as tc:
        reg = tc.post(
            "/api/v1/auth/register",
            json={"email": "e2e_pg@example.in", "password": "StrongPassword#2026"},
        )
        assert reg.status_code == 201
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        acct = tc.post(
            "/api/v1/accounts",
            headers=headers,
            json={
                "name": "SBI Savings",
                "account_type_code": "savings",
                "opening_balance": "15000.00",
            },
        )
        assert acct.status_code == 201

        tx = tc.post(
            "/api/v1/transactions",
            headers=headers,
            json={
                "account_id": acct.json()["id"],
                "amount": "2499.75",
                "currency": "INR",
                "transaction_type": "expense",
                "description": "Electricity Bill",
                "transaction_date": "2026-12-16T14:30:00+05:30",
            },
        )
        assert tx.status_code == 201

        refreshed_acct = tc.get(f"/api/v1/accounts/{acct.json()['id']}", headers=headers).json()
        assert refreshed_acct["balances"]["ledger_balance"] == "12500.2500"
