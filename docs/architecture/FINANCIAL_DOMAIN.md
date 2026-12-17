# ArthIQ — Financial Domain & Arithmetic Specification

**Version**: 1.0 (Phase 03 Implementation)
**Implementation**: `backend/app/services/financial_engine.py`, `backend/app/core/money.py`

---

## 1. Numeric Representation

- All monetary values use `decimal.Decimal` quantized to `0.0001` (`NUMERIC(19, 4)` in PostgreSQL).
- Pydantic input validation (`ExactMoney`, `PositiveExactMoney`) explicitly rejects Python `float` values so IEEE-754 binary floating-point rounding never enters the system.
- JSON API payloads serialize monetary values as base-10 decimal strings (e.g., `"1499.5000"`).

---

## 2. Transaction Types & Direction Semantics

Every ledger row has `amount > 0`, `transaction_type`, `direction` (`credit` or `debit`), and `status` (`pending`, `posted`, `voided`, `reconciled`).

| Transaction Type | Account Direction | Account Balance Effect | Effect on Aggregate Period Income / Expense |
| :--- | :--- | :--- | :--- |
| `income` | `credit` | `+amount` | Increases `gross_income` |
| `expense` | `debit` | `-amount` | Increases `gross_expense` |
| `transfer` | 2 linked legs (`debit` source, `credit` destination) | `-amount` on source, `+amount` on dest (Net worth change = `0`) | **Excluded** from income & expense; tracked separately in `internal_transfer_volume` |
| `refund` | `credit` | `+amount` | Increases `total_refunds`; reduces `net_expense` (`gross_expense - total_refunds`) without inflating `gross_income` |
| `reversal` | Opposite of linked transaction | Reverses original leg | Included in `net_reversals` and `net_cash_flow` |
| `adjustment` | `credit` or `debit` | `+amount` or `-amount` | `opening_balance` excluded from period cash flow; manual adjustments tracked in `net_adjustments` |

---

## 3. Balance Definitions (Explicitly Separated)

ArthIQ never mixes balance concepts:

1. **Opening Balance**: Stored on `accounts.opening_balance` (`opening_balance_date`) AND written atomically at account creation as an explicit ledger transaction (`transaction_type = 'adjustment'`, `source = 'opening_balance'`, `status = 'posted'`).
2. **Ledger Balance**: Transaction-derived sum of `signed_account_effect` across all `posted` and `reconciled` transactions for that account (`voided` and `pending` excluded).
3. **Available Balance**:
   - For asset accounts (`cash`, `savings`, `current`, `bank`, `wallet`): `ledger_balance - pending_debits` (pending outflows hold funds immediately; unsettled pending credits do not inflate available funds).
   - For liability / credit card accounts with `credit_limit`: `credit_limit + ledger_balance - pending_debits`.
4. **Reconciled Balance**: Sum of `signed_account_effect` across `status = 'reconciled'` transactions only (matching verified external statements in `account_statements`).
5. **Projected Balance**: Computed exclusively in Phase 07/08 forecasting and simulation services; never stored as or mixed with `ledger_balance` or `available_balance`.
