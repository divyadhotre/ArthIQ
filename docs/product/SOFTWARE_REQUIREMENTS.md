# ArthIQ — Software Requirements Specification (SRS)

**Version**: 1.0 (Phase 01 Baseline)
**Traceability**: Maps `PRD.md` goals to verifiable system requirements (`REQ-*`) and target phases (`ROADMAP.md`).

---

## 1. Conventions

- **Requirement IDs**: `FR-*` (Functional), `NFR-*` (Non-Functional), `FIN-*` (Financial Correctness), `SEC-*` (Security & Privacy), `AI-*` (AI/ML Integrity).
- **Monetary Representation**: All amounts use base-10 decimal strings in JSON (`"1250.5000"`), `decimal.Decimal` in Python, and `NUMERIC(19, 4)` in PostgreSQL alongside ISO 4217 3-letter currency codes (`INR` default).

---

## 2. Functional Requirements

### 2.1 Authentication & Identity (`Phase 02`)
- **FR-AUTH-01**: Users can register using email and password meeting minimum strength policy (`>= 12` chars, validated against breach/common patterns).
- **FR-AUTH-02**: Passwords are hashed using Argon2id before persistence; plaintext passwords are never logged or stored.
- **FR-AUTH-03**: Login issues short-lived JWT access tokens (default 15 minutes) and opaque/tracked rotating refresh tokens (default 14 days).
- **FR-AUTH-04**: Refresh token rotation invalidates the prior token and detects reuse (revoking the token family on replay).
- **FR-AUTH-05**: Logout and "revoke all sessions" invalidate active refresh tokens immediately.

### 2.2 Onboarding & Financial Accounts (`Phase 02–03`)
- **FR-ACC-01**: First-time users complete onboarding specifying persona profile (optional: student, salaried, individual), monthly cycle start day (1–28), and default currency (`INR`).
- **FR-ACC-02**: Users can create, edit, archive (soft-deactivate), and list financial accounts (`savings_bank`, `salary_account`, `cash_wallet`, `credit_card`, `investment_cash`, `loan_liability`).
- **FR-ACC-03**: Opening balances are recorded as explicit, immutable opening-balance ledger entries (`type=adjustment` or `opening_balance` provenance), never silent mutable counters.

### 2.3 Core Financial Ledger (`Phase 03`)
- **FR-LED-01**: Transactions require `account_id`, `transaction_type` (`income`, `expense`, `transfer`, `refund`, `reversal`, `adjustment`), `status` (`pending`, `posted`, `voided`, `reconciled`), `amount > 0` (direction derived from type/posting leg), `currency` (ISO 4217), and `occurred_at` timestamp.
- **FR-LED-02**: Internal transfers link `source_account_id` and `destination_account_id` (or paired transfer group ID) and are excluded from aggregate income and expense totals.
- **FR-LED-03**: Refunds can link to an `original_transaction_id` (owned by the same user) and adjust net category spend accurately without falsely inflating gross income.
- **FR-LED-04**: Corrections to posted financial transactions create audit log entries (and reversals/adjustments where appropriate) preserving provenance.
- **FR-LED-05**: Users can filter, search, paginate, categorize, tag, and export transactions.

### 2.4 Statement & Receipt Ingestion (`Phase 05`)
- **FR-ING-01**: Users can upload CSV bank statements, PDF bank statements, and receipt images/PDFs (`PNG`, `JPEG`, `PDF`) up to configured size limit (default 10 MB).
- **FR-ING-02**: Uploaded files undergo MIME/magic-byte validation, filename sanitization, SHA-256 content hashing, and storage in private non-public storage.
- **FR-ING-03**: Duplicate file uploads or duplicate transaction rows are detected idempotently via file hash + row fingerprint and flagged rather than silently duplicated.
- **FR-ING-04**: Parsed statement rows and OCR receipt fields enter a `review_required` staging state before committing to the verified ledger.
- **FR-ING-05**: Statement imports check extracted closing balance against computed ledger balance when provided; unreconciled discrepancies block silent auto-commit and surface a reconciliation warning.

### 2.5 Budgets & Savings Goals (`Phase 04`)
- **FR-BUD-01**: Users can create category or overall budgets per cycle (calendar month or custom salary/allowance cycle) with warning thresholds (e.g., 80%, 100%).
- **FR-BUD-02**: Budget utilization is computed deterministically from verified `posted`/`reconciled` expenses minus linked refunds, excluding transfers.
- **FR-GOL-01**: Users can create savings goals with target amount, target date, optional linked account, and manual or rule-tracked contributions.

### 2.6 Deterministic Analytics & Reports (`Phase 04, 10`)
- **FR-ANA-01**: System provides cash-flow summary (gross income, gross expenses, net refunds, internal transfer volume shown separately, net savings, savings rate).
- **FR-ANA-02**: System computes category breakdowns, daily/weekly burn rate, and remaining cycle runway.
- **FR-REP-01**: Users can generate and download verified financial reports (CSV and structured PDF summary) scoped strictly to their authenticated user data.

### 2.7 Machine Learning Intelligence (`Phase 06–07`)
- **FR-ML-01**: Auto-categorizer suggests category + confidence score for uncategorized or imported transactions.
- **FR-ML-02**: User category corrections are persisted as feedback events used to refine rules and train versioned model updates.
- **FR-ML-03**: Recurring-expense detector identifies periodic outflows (subscriptions, rent, EMIs, SIPs) with expected cadence and next due window.
- **FR-ML-04**: Anomaly detector flags unusual amounts, unexpected merchant spikes, or potential duplicate debits with human-readable reasons.
- **FR-ML-05**: Cash-flow forecaster predicts 30/60/90-day projected balance bands (`p10`, `p50`, `p90`) using verified history + recurring commitments, explicitly surfacing insufficient-data states.

### 2.8 Counterfactual Simulation Engine (`Phase 08`)
- **FR-SIM-01**: Users can run what-if simulations (one-time expense, recurring EMI, income change, budget cut) against a read-only snapshot of their balances, recurring commitments, and goals.
- **FR-SIM-02**: Simulations execute in isolated memory/simulation tables and **must never mutate** the actual financial ledger.

### 2.9 Agentic Financial Copilot (`Phase 09`)
- **FR-AI-01**: Users can converse with the ArthIQ Copilot in natural language to ask about their spending, balances, forecasts, anomalies, and simulations.
- **FR-AI-02**: All numeric figures stated by the copilot must come from executed backend tools scoped to the server-authenticated `user_id`.
- **FR-AI-03**: Proposed write operations (creating a budget, setting a savings goal, re-categorizing transactions) generate an explicit `Proposal` requiring user confirmation before execution.

### 2.10 Privacy & Account Controls (`Phase 10`)
- **FR-PRV-01**: Users can inspect active sessions, audit log history, and AI/ML consent settings.
- **FR-PRV-02**: Users can request full data export (ledger, budgets, goals, uploaded documents metadata) and initiate irreversible account & private-document deletion.

---

## 3. Financial Correctness Requirements (`FIN-*`)

- **FIN-01**: No `float` / IEEE-754 binary floating-point type in monetary models, schemas, services, or arithmetic.
- **FIN-02**: PostgreSQL columns for money use `NUMERIC(19, 4)`.
- **FIN-03**: Every ledger-affecting write executes inside an atomic database transaction (`BEGIN` ... `COMMIT` / `ROLLBACK`).
- **FIN-04**: Currency code (ISO 4217) is stored explicitly on every account, transaction, budget, goal, and simulation.
- **FIN-05**: Internal transfers never alter net worth or inflate income/expense totals.

---

## 4. Security & Privacy Requirements (`SEC-*`)

- **SEC-01**: Every multi-tenant query filters explicitly by `user_id` derived from trusted JWT context.
- **SEC-02**: LLM prompts, tools, and API payloads cannot override `user_id`.
- **SEC-03**: Rate limiting protects `/auth/*`, `/imports/*`, and `/ai/*` endpoints.
- **SEC-04**: Logs redact authorization headers, tokens, passwords, raw statement text, and sensitive account numbers.
- **SEC-05**: Sensitive actions (login failures, token refresh, password change, statement import commit, export, deletion, AI write confirmation) emit immutable audit events.

---

## 5. Non-Functional Requirements (`NFR-*`)

- **NFR-PERF-01**: Health endpoint responds in `< 50 ms`; core CRUD and cached analytics endpoints target `< 300 ms` p95.
- **NFR-REL-01**: Core ledger, budgeting, and deterministic analytics remain 100% operational if ML inference or external LLM providers are offline.
- **NFR-UX-01**: Web and Android UIs implement loading, empty, validation, error, and success states with WCAG 2.1 AA keyboard/screen-reader support on web.
- **NFR-OBS-01**: Every request carries a correlation `X-Request-ID` propagated through structured JSON logs.
