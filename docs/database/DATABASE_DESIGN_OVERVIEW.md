# ArthIQ — Database Design Overview

**Version**: 1.0 (Phase 01 Baseline)
**Engine**: PostgreSQL 16 + `pgvector` extension
**ORM / Migrations**: SQLAlchemy 2.x + Alembic

---

## 1. Financial Schema Rules

1. **Exact Monetary Types**: Every amount column uses `NUMERIC(19, 4)` (15 integer digits + 4 fractional digits) paired with `currency CHAR(3)` (ISO 4217, default `'INR'`).
2. **Primary Keys**: `UUID` (v4/v7) for all entities to avoid sequential ID enumeration.
3. **Tenant Isolation**: Every user-owned table carries `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` and composite indexes starting with `user_id`.
4. **Timestamps**: `created_at` and `updated_at` stored as `TIMESTAMPTZ` in UTC.
5. **Auditability & Soft Voiding**: Financial transactions are never silently deleted once posted; corrections use `status = 'voided'` or linked `reversal`/`adjustment` entries plus immutable `audit_logs`.

---

## 2. Core Entity Relationship Model

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ FINANCIAL_ACCOUNTS : owns
    USERS ||--o{ CATEGORIES : defines
    USERS ||--o{ TRANSACTIONS : records
    USERS ||--o{ IMPORT_JOBS : uploads
    USERS ||--o{ BUDGETS : sets
    USERS ||--o{ SAVINGS_GOALS : tracks
    USERS ||--o{ AUDIT_LOGS : generates

    FINANCIAL_ACCOUNTS ||--o{ TRANSACTIONS : holds
    CATEGORIES ||--o{ TRANSACTIONS : classifies
    IMPORT_JOBS ||--o{ IMPORT_STAGED_ROWS : produces
    IMPORT_JOBS ||--o{ DOCUMENTS : references
    TRANSACTIONS ||--o{ TRANSACTIONS : "refund/reversal link"
    TRANSACTIONS ||--o{ CATEGORY_FEEDBACK : receives
```

---

## 3. Planned Tables by Phase

| Table Group | Core Tables | Key Columns & Constraints | Phase |
| :--- | :--- | :--- | :--- |
| **Identity & Sessions** | `users`, `user_profiles`, `refresh_tokens`, `audit_logs` | Unique normalized `email`, `argon2_hash`, `token_hash` unique, `family_id` for replay detection | Phase 02 |
| **Accounts & Categories** | `financial_accounts`, `categories` | `account_type`, `currency CHAR(3)`, `is_archived`, system + custom categories | Phase 03 |
| **Core Ledger** | `transactions`, `transfer_groups` | `transaction_type` enum (`income`, `expense`, `transfer`, `refund`, `reversal`, `adjustment`), `status` enum (`pending`, `posted`, `voided`, `reconciled`), `amount NUMERIC(19,4) CHECK (amount > 0)`, `original_transaction_id`, `import_row_id`, `idempotency_key` unique per user | Phase 03 |
| **Budgets & Goals** | `budgets`, `savings_goals`, `goal_contributions` | `limit_amount NUMERIC(19,4)`, `cycle_start_day`, `target_amount NUMERIC(19,4)`, `target_date` | Phase 04 |
| **Ingestion & Private Docs** | `documents`, `import_jobs`, `import_staged_rows` | `sha256_hash`, `storage_key`, `row_fingerprint` unique constraint per account/user for idempotency, `reconciliation_diff NUMERIC(19,4)` | Phase 05 |
| **ML & Feedback** | `category_feedback`, `recurring_patterns`, `anomaly_flags`, `forecast_runs` | `model_version`, `confidence NUMERIC(5,4)`, `cadence`, `p10/p50/p90 NUMERIC(19,4)` | Phase 06–07 |
| **Simulations** | `simulation_scenarios`, `simulation_runs` | Read-only snapshot reference + JSONB counterfactual parameters + projected `NUMERIC(19,4)` outcomes | Phase 08 |
| **AI & RAG** | `ai_conversations`, `ai_messages`, `ai_proposals`, `document_embeddings` | `proposal_status` (`pending_confirmation`, `approved`, `rejected`, `expired`), `embedding VECTOR(384/768)` scoped by `user_id` | Phase 09 |

---

## 4. Alembic Migration Conventions

- Migration environment lives in `backend/migrations/`.
- File naming convention: `YYYYMMDD_HHMM_<short_slug>.py` (configured via `file_template` in `backend/alembic.ini`).
- Every migration must implement both `upgrade()` and `downgrade()`.
- Phase 01 establishes the Alembic harness; the initial schema revision (`0001_users_and_auth`) will be generated and tested against PostgreSQL in Phase 02.
