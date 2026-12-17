# ArthIQ — Complete Database Schema & Entity-Relationship Diagram

**Version**: 1.0 (Phase 03 Implementation)
**Authoritative Migration**: `backend/migrations/versions/20261217_2200_0001_initial_arthiq_schema.py`
**ORM Package**: `backend/app/models/`

---

## 1. Complete Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--|| USER_PROFILES : "has profile"
    USERS ||--|| USER_PREFERENCES : "has preferences"
    USERS ||--o{ REFRESH_TOKENS : "holds sessions"
    USERS ||--o{ PASSWORD_RESET_TOKENS : "requests reset"
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : "verifies email"
    USERS ||--o{ AUDIT_EVENTS : "generates"

    USERS ||--o{ ACCOUNT_TYPES : "custom types"
    ACCOUNT_TYPES ||--o{ ACCOUNTS : "classifies"
    USERS ||--o{ ACCOUNTS : "owns"
    ACCOUNTS ||--o{ ACCOUNT_BALANCE_SNAPSHOTS : "snapshots"
    ACCOUNTS ||--o{ ACCOUNT_STATEMENTS : "reconciles"
    ACCOUNTS ||--o{ ACCOUNT_IMPORTS : "imports into"
    ACCOUNT_STATEMENTS ||--o{ ACCOUNT_IMPORTS : "links"

    USERS ||--o{ TRANSACTION_CATEGORIES : "custom categories"
    TRANSACTION_CATEGORIES ||--o{ TRANSACTION_CATEGORY_RULES : "maps via"
    USERS ||--o{ MERCHANTS : "owns"
    MERCHANTS ||--o{ MERCHANT_ALIASES : "aliases"
    ACCOUNT_IMPORTS ||--o{ TRANSACTION_IMPORT_ROWS : "stages"

    ACCOUNTS ||--o{ TRANSACTIONS : "holds"
    TRANSACTION_CATEGORIES ||--o{ TRANSACTIONS : "categorizes"
    MERCHANTS ||--o{ TRANSACTIONS : "attaches"
    TRANSACTION_IMPORT_ROWS ||--o{ TRANSACTIONS : "provenance"
    TRANSACTIONS ||--o{ TRANSACTION_LINKS : "links"
    TRANSACTIONS ||--o{ TRANSACTION_ATTACHMENTS : "attaches"
    UPLOADED_DOCUMENTS ||--o{ TRANSACTION_ATTACHMENTS : "stores receipt"
    TRANSACTIONS ||--o{ TRANSACTION_FEEDBACK : "receives correction"
    TRANSACTIONS ||--o{ TRANSACTION_HISTORY : "audits changes"

    USERS ||--o{ BUDGETS : "sets"
    BUDGETS ||--o{ BUDGET_CATEGORIES : "scopes"
    BUDGETS ||--o{ BUDGET_PERIODS : "tracks cycle"
    USERS ||--o{ SAVINGS_GOALS : "plans"
    SAVINGS_GOALS ||--o{ GOAL_CONTRIBUTIONS : "accumulates"

    MODEL_VERSIONS ||--o{ ANOMALY_RESULTS : "scores"
    MODEL_VERSIONS ||--o{ FORECAST_RESULTS : "predicts"
    USERS ||--o{ RECURRING_PAYMENT_PATTERNS : "detects"
    TRANSACTIONS ||--o{ ANOMALY_RESULTS : "flags"
    USERS ||--o{ PREDICTION_FEEDBACK : "evaluates"

    USERS ||--o{ AI_CONVERSATIONS : "chats"
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : "contains"
    AI_MESSAGES ||--o{ AI_TOOL_EXECUTION_LOGS : "invokes"
    AI_MESSAGES ||--o{ AI_EVIDENCE_REFERENCES : "cites"
    AI_CONVERSATIONS ||--o{ AI_PROPOSALS : "proposes"

    UPLOADED_DOCUMENTS ||--o{ EXTRACTION_JOBS : "processes"
    EXTRACTION_JOBS ||--o{ EXTRACTED_FIELDS : "extracts"
    EXTRACTION_JOBS ||--o{ DOCUMENT_REVIEWS : "reviews"

    USERS ||--o{ GENERATED_REPORTS : "creates"
    GENERATED_REPORTS ||--o{ REPORT_EXPORTS : "exports"
```

---

## 2. Schema Design Rules, Constraints & Delete Behaviour

1. **Primary Keys**: Every table uses `UUID` primary keys (`Uuid(as_uuid=True)`).
2. **Exact Monetary Columns**: All monetary values use `NUMERIC(19, 4)` paired with `currency VARCHAR(3)` (`ck_*_currency_iso4217`).
3. **Positive Ledger Amounts**: `transactions.amount` enforces `CHECK (amount > 0)` (`ck_tx_amount_positive`); credit vs. debit effect is carried explicitly by `direction IN ('debit', 'credit')` and `transaction_type`.
4. **Idempotency Constraints**:
   - `transactions`: `UNIQUE (user_id, idempotency_key)` prevents double-posting on client retry.
   - `account_imports`: `UNIQUE (user_id, file_sha256, account_id)`.
   - `transaction_import_rows`: `UNIQUE (user_id, row_fingerprint)`.
5. **Delete & Archive Behaviour**:
   - `accounts.account_id` on `transactions` uses `ON DELETE RESTRICT` so accounts with financial history cannot be silently erased; users archive accounts (`is_archived = true`, `archived_at`).
   - User-facing deletion of a posted transaction transitions `status` to `'voided'` and appends a `transaction_history` row rather than physically deleting history.
   - Top-level `users` deletion cascades (`ON DELETE CASCADE`) for user-initiated privacy account erasure, while `audit_events.user_id` uses `ON DELETE SET NULL` to retain anonymized security trail records.
