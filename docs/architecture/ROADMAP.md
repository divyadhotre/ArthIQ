# ArthIQ — 10-Phase Implementation Roadmap

**Version**: 1.0 (Phase 01 Baseline)

---

## 1. Phase Dependency Graph

```mermaid
flowchart LR
    P1["P01: Discovery & Foundation"] --> P2["P02: Auth & User Isolation"]
    P2 --> P3["P03: Accounts & Core Ledger"]
    P3 --> P4["P04: Budgets, Goals & Analytics"]
    P3 --> P5["P05: Statement & Receipt Ingestion"]
    P4 --> P6["P06: ML Categorization, Recurring & Anomalies"]
    P5 --> P6
    P4 --> P7["P07: Cash-Flow Forecasting"]
    P6 --> P7
    P4 --> P8["P08: Counterfactual Simulation Engine"]
    P7 --> P8
    P8 --> P9["P09: LangGraph Financial Copilot & RAG"]
    P9 --> P10["P10: Exports, Privacy, Hardening & Release"]
```

---

## 2. Detailed Phase Breakdown

### Phase 01 — Product Discovery, System Architecture & Engineering Foundation (Current)
- **Dependencies**: None.
- **Responsible Modules**: `docs/`, root configs, `backend/` base, `packages/`, `apps/`, `infrastructure/`, `.github/`.
- **API**: `/api/v1/health`, `/api/v1/health/ready`, OpenAPI export harness.
- **Database**: `pgvector` init SQL, Alembic harness configured.
- **UI**: Minimal Next.js & Expo TypeScript skeletons.
- **Testing**: Config validation, logging redaction, health endpoint `pytest` suite, TypeScript config check.
- **Acceptance Criteria**: Clean monorepo, validated settings, documented ADRs/PRD/SRS, reproducible local instructions, CI workflow defined.

### Phase 02 — Identity, Authentication, Onboarding & Security Baseline
- **Dependencies**: Phase 01 + running PostgreSQL & Redis.
- **Responsible Modules**: `backend/app/security/`, `api/v1/auth.py`, `api/v1/users.py`, `apps/web`, `apps/android`.
- **API**: `/api/v1/auth/*`, `/api/v1/users/me*`.
- **Database**: `users`, `user_profiles`, `refresh_tokens`, `audit_logs`.
- **UI**: Register, Login, Onboarding wizard, Session/Auth guard in Web & Android.
- **Testing**: Argon2id hash tests, refresh-token replay detection tests, rate-limit tests, IDOR auth isolation tests, Web E2E login.
- **Acceptance Criteria**: End-to-end auth + onboarding working on Web and Android with rotating refresh tokens and audit trail.

### Phase 03 — Financial Accounts & Core Decimal Ledger
- **Dependencies**: Phase 02.
- **Responsible Modules**: `backend/app/models/`, `repositories/`, `services/ledger*`, `packages/shared-types`, `apps/web`, `apps/android`.
- **API**: `/api/v1/accounts/*`, `/api/v1/transactions/*`.
- **Database**: `financial_accounts`, `categories`, `transactions`, `transfer_groups`.
- **UI**: Accounts list/create, opening balance flow, manual transaction & transfer/refund forms, transaction explorer.
- **Testing**: Exact `Decimal` property tests, transfer-neutrality tests, refund linkage tests, concurrent write transaction tests.
- **Acceptance Criteria**: Users can manage accounts and record/filter/void transactions with exact `NUMERIC(19,4)` correctness.

### Phase 04 — Budgets, Savings Goals & Deterministic Analytics
- **Dependencies**: Phase 03.
- **Responsible Modules**: `backend/app/services/budget*`, `goal*`, `analytics*`, Web & Android dashboard charts.
- **API**: `/api/v1/budgets/*`, `/api/v1/goals/*`, `/api/v1/analytics/*`.
- **Database**: `budgets`, `savings_goals`, `goal_contributions`.
- **UI**: Cycle cash-flow dashboard, budget progress bars, savings goal tracker with loading/empty/error states.
- **Testing**: Deterministic cash-flow summation tests (verifying transfers excluded and refunds netted), budget threshold unit & API tests.
- **Acceptance Criteria**: Real-time deterministic analytics, budgets, and goals functioning identically across Web and Android.

### Phase 05 — Statement & Receipt Ingestion Pipeline (OCR + Celery)
- **Dependencies**: Phase 03 + Redis + Celery worker.
- **Responsible Modules**: `backend/app/services/ingestion/`, Celery workers, private storage adapter, Web & Android upload/review UI.
- **API**: `/api/v1/imports/*`.
- **Database**: `documents`, `import_jobs`, `import_staged_rows`.
- **UI**: Upload dropzone/camera picker, job progress polling, reconciliation warning banner, staged row review & commit screen.
- **Testing**: Idempotent duplicate file/row tests, malformed/magic-byte rejection tests, OCR mock/sample fixture tests, reconciliation mismatch block tests.
- **Acceptance Criteria**: CSV/PDF statements & image receipts ingest into `review_required`, prevent silent duplicates, and commit atomically.

### Phase 06 — ML Intelligence I: Categorizer, Recurring & Anomaly Detection
- **Dependencies**: Phase 04, Phase 05.
- **Responsible Modules**: `ml/preprocessing/`, `ml/features/`, `ml/training/`, `ml/evaluation/`, `ml/inference/`, `backend/app/services/ml*`.
- **API**: `/api/v1/ml/categorize`, `/feedback/category`, `/recurring`, `/anomalies`.
- **Database**: `category_feedback`, `recurring_patterns`, `anomaly_flags`.
- **UI**: Auto-category confidence badges, one-click correction, Recurring Commitments view, Anomaly Investigation queue.
- **Testing**: Reproducible offline evaluation metrics script, train/serve feature parity tests, user feedback persistence tests.
- **Acceptance Criteria**: Versioned models trained on documented synthetic/public datasets, real measured metrics recorded, rule fallbacks verified.

### Phase 07 — ML Intelligence II: Cash-Flow Forecasting
- **Dependencies**: Phase 04, Phase 06.
- **Responsible Modules**: `ml/models/forecaster*`, `ml/evaluation/`, `backend/app/services/forecast*`.
- **API**: `/api/v1/ml/forecast`.
- **Database**: `forecast_runs`.
- **UI**: 30/60/90-day balance trajectory chart with `p10–p90` band and explicit data-sufficiency banner.
- **Testing**: Backtesting MAE/quantile coverage tests, cold-start behavior tests (`< 30` days history).
- **Acceptance Criteria**: Calibrated forecasts with uncertainty bands and honest low-history warnings.

### Phase 08 — Counterfactual Purchase & Decision Simulation Engine
- **Dependencies**: Phase 04, Phase 07.
- **Responsible Modules**: `backend/app/services/simulation*`, Web & Android Simulation Lab.
- **API**: `/api/v1/simulations/*`.
- **Database**: `simulation_scenarios`, `simulation_runs`.
- **UI**: Upfront vs. EMI purchase simulator showing minimum balance impact and goal delay delta.
- **Testing**: Invariant test asserting ledger row count & account balances before == after every simulation run.
- **Acceptance Criteria**: Non-mutating what-if simulations accurately reflect goal and cash-flow impacts.

### Phase 09 — LangGraph Financial Copilot & User-Scoped RAG
- **Dependencies**: Phase 08 (all deterministic tools complete).
- **Responsible Modules**: `ai/graphs/`, `ai/tools/`, `ai/rag/`, `ai/guardrails/`, `ai/evaluations/`, `backend/app/api/v1/ai.py`.
- **API**: `/api/v1/ai/*`.
- **Database**: `ai_conversations`, `ai_messages`, `ai_proposals`, `document_embeddings` (`pgvector`).
- **UI**: Copilot chat drawer/screen with tool-citation badges and explicit Approve/Reject Proposal cards.
- **Testing**: Prompt-injection security tests, cross-tenant RAG isolation tests, human-confirmation gate tests, offline LLM fallback tests.
- **Acceptance Criteria**: Copilot answers strictly from authorized backend tools and never executes writes without user confirmation.

### Phase 10 — Reports, Privacy Controls, Hardening & Production Readiness
- **Dependencies**: Phase 09.
- **Responsible Modules**: `backend/app/services/reports/`, `privacy/`, Playwright E2E suite, deployment manifests.
- **API**: `/api/v1/reports/*`, `/api/v1/privacy/*`.
- **Database**: Export & deletion job tracking.
- **UI**: Report export center, privacy/consent/session/audit dashboard, data export & account deletion flows.
- **Testing**: Full Playwright E2E suite, security audit checklist, load/latency baseline, backup/restore drill.
- **Acceptance Criteria**: End-to-end verified Web + Android + Backend release candidate.
