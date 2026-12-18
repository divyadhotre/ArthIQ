# ArthIQ — Final-Year Engineering Project Report
## India-First AI-Powered Personal Financial Intelligence Platform

---

## 1. Project Abstract

**ArthIQ** (*"Understand Money. Master Decisions."*) is an original, India-first personal financial intelligence platform built for students, salaried professionals, and individuals managing everyday INR finances. Conventional expense trackers primarily store manual debit entries and display basic charts; by contrast, ArthIQ enforces an auditable core financial ledger grounded in exact base-10 arithmetic (`decimal.Decimal` and PostgreSQL `NUMERIC(19, 4)`), stages multi-format financial evidence (CSV bank statements, digital/scanned PDFs, and receipt images via Tesseract OCR) behind explicit human review gates, applies Scikit-learn and robust statistical pipelines for merchant resolution, categorization, recurring detection, anomaly detection, expense forecasting, and budget-overrun estimation, and pairs these services with a bounded **LangGraph** Agentic Financial Copilot operating strictly on authorised backend tools and confirmation-gated write proposals. Both the **Next.js** web application and the offline-first **Expo React Native** Android client share a single typed **FastAPI** and **OpenAPI 3.1** contract backed by **PostgreSQL** and **Argon2id** session security.

---

## 2. Problem Statement

Personal financial software commonly exhibits four systemic weaknesses for Indian users:
1. **Binary Float Drift & Transfer Double-Counting**: Apps using IEEE-754 floating-point math accumulate rounding errors, and unlinked UPI/wallet self-transfers artificially double gross income and expenses.
2. **Noisy Indian Banking Narration & Unverified Imports**: UPI references (`UPI/DR/SWIGGY/...`), bank acronyms (`NEFT`, `IMPS`), and scanned receipts lead to fragile categorization or silent duplicate ledger writes when imports lack idempotency and review gates.
3. **Opaque AI Claims Without Financial Grounding**: Naive chatbots compute numbers from conversational tokens, hallucinate balances, or blur deterministic ledger totals with statistical forecasts.
4. **Disconnected Mobile/Offline Experience**: Mobile users lose entries or duplicate transactions during transient connectivity drops without idempotency keys and optimistic concurrency detection.

---

## 3. Motivation and Objectives

- **Ledger Integrity First**: Guarantee zero binary float arithmetic on money, transfer-neutral cash-flow aggregation, refund netting, immutable edit/void audit trails, and idempotent imports.
- **Evidence-First Ingestion**: Extract structured rows from CSV, PDF, and receipt images with duplicate detection and reconciliation difference reporting before committing to the database.
- **Explainable ML With Sufficiency Gates**: Provide confidence-calibrated categorization, multi-cycle recurring detection (`>= 2` cycles), neutral spending anomaly detection (never claiming unverified fraud), uncertainty-bounded (`p10`/`p50`/`p90`) forecasts, and budget-overrun prediction, while withholding forecasts when history is insufficient (`< 14` history days or `< 5` active expense days).
- **Safe Agentic AI**: Separate LLM orchestration from database truth using deterministic tool calls scoped strictly by server-verified JWT `user_id` and requiring human confirmation before any write action.
- **Cross-Platform Consistency**: Serve both Web and offline-first Android from one modular FastAPI monolith and shared TypeScript packages (`@arthiq/shared-types`, `@arthiq/api-client`, `@arthiq/design-tokens`).

---

## 4. Existing-System Limitations

| Category | Limitation in Conventional Trackers | ArthIQ Approach |
| :--- | :--- | :--- |
| Arithmetic | IEEE-754 `float` / JS `number` | Python `Decimal`, PostgreSQL `NUMERIC(19, 4)`, JSON string decimals |
| Self-Transfers | Counted as expense + income | Paired debit/credit legs (`transfer_group_id`), excluded from cashflow spend |
| Statement Imports | Auto-committed without review or duplicate checks | Staged `review_required` rows, SHA-256 + row fingerprint dedupe, reconciliation check |
| AI Assistants | Prompt-only calculations, unconfirmed writes | Tool-only authoritative numbers, LangGraph bounds (`<= 4` calls), `AIProposal` approval gate |
| Mobile Offline | Lost edits or duplicate posts on retry | `AsyncStorage` offline queue, deterministic `Idempotency-Key`, `expected_updated_at` 409 check |

---

## 5. Proposed-System Explanation

ArthIQ operates as a **modular monolith** following the cycle:
`INGEST → VERIFY → UNDERSTAND → ANALYSE → PREDICT → GUIDE → LEARN FROM FEEDBACK`.
Instead of introducing microservices prematurely, domain separation (`api/`, `services/`, `repositories/`, `models/`, `schemas/`, `security/` alongside `ml/` and `ai/`) enforces clean interfaces while maintaining single-transaction PostgreSQL ACID guarantees across ledger writes, import commits, budgets, and AI proposal confirmations.

---

## 6. Functional and Non-Functional Requirements

### Functional Requirements (Implemented Scope)
- Argon2id registration/login, rotating refresh tokens with replay-family revocation, password reset/email verification architecture, profile & privacy consent toggles (`ai_copilot_enabled`, `ml_personalization_enabled`).
- Multi-type account management (`savings`, `current`, `cash`, `wallet`, `credit_card`, custom types) with opening balance entries and ledger/available/reconciled views.
- Transaction lifecycle (income, expense, paired transfer, refund, reversal, adjustment), search, pagination, category assignment, and edit history.
- CSV, PDF (`pypdf`/`pdfplumber` with Tesseract OCR fallback), and PNG/JPEG receipt OCR ingestion with preview editing and explicit commit/cancel.
- Active-cycle budgets CRUD and real-time threshold/exceeded status.
- ML categorization + user feedback rules, merchant normalization, anomaly detection, recurring detection, expense forecasting, budget overrun risk, and 30-day behaviour insights.
- LangGraph Financial Copilot with 9 authorised read tools, tenant-scoped RAG, prompt-injection guardrails, and `create_budget` confirmation proposals across Web and Android.
- Deferred scope explicitly marked: Savings Goals CRUD (`/goals`), Counterfactual Purchase Simulator, and PDF/CSV Report Export Jobs (`/reports`).

### Non-Functional Requirements
- Exact decimal precision (`NUMERIC(19, 4)`), strict JWT server-side user isolation (`404` on cross-user probes), `10 MB` max upload with magic-byte checks, WCAG AA theme contrast verification across Light & Dark Precision Ledger tokens, and sliding-window rate limits (in-memory or optional Redis).

---

## 7. System Architecture Diagram

```mermaid
flowchart LR
    Web["Next.js 15 Web Client\n(TypeScript + BFF Cookie Route)"]
    Android["Expo SDK 52 Android App\n(SecureStore + Offline Queue)"]
    Packages["Shared Packages\n@arthiq/shared-types\n@arthiq/api-client\n@arthiq/design-tokens"]

    Web --> Packages
    Android --> Packages

    Web -- "HTTPS / REST JSON\n(Bearer JWT + HttpOnly Cookie BFF)" --> API["FastAPI Modular Monolith\n(/api/v1 Routers & Auth)"]
    Android -- "HTTPS / REST JSON\n(Bearer JWT + Idempotency-Key)" --> API

    API --> Ledger["Domain Services & Financial Engine\n(Accounts, Transactions, Budgets, Audit)"]
    API --> Ingestion["Ingestion & OCR Pipeline\n(CSV, PDF, Tesseract, Private Storage)"]
    API --> ML["ML Engine (ml/)\n(Scikit-learn, Forecasting, Anomalies)"]
    API --> AI["Agentic AI (ai/)\n(LangGraph, Guardrails, Tools, RAG)"]

    Ledger --> PG[("PostgreSQL 16/18\nAuthoritative NUMERIC(19,4) Ledger")]
    Ingestion --> PG
    Ingestion --> PrivFiles["Private Document Storage\n(Non-public local root)"]
    AI --> PG
    API -. "Optional Distributed Rate Limit" .-> Redis[("Redis 7")]
```

---

## 8. Backend Architecture

The FastAPI application (`backend/app/`) strictly isolates HTTP concerns from financial rules:
- **Routers (`app/api/v1/`)**: `auth.py`, `users.py`, `accounts.py`, `transactions.py`, `imports.py`, `budgets.py`, `ml.py`, `ai.py`, `health.py`.
- **Middleware (`app/middleware/request_context.py`)**: Validated `X-Request-ID`, redacted JSON access logging, security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store`).
- **Services (`app/services/`)**: Business logic, `financial_engine.py`, `ingestion_service.py`, `budget_service.py`, `ml_service.py`, `ai_service.py`, `storage_service.py`.
- **Repositories (`app/repositories/`)**: Ownership-filtered SQLAlchemy ORM queries; `user_id` is always injected from verified JWT claims.
- **Security & Rate Limiting (`app/security/`, `app/core/rate_limit.py`)**: Argon2id hashing, JWT validation, trusted-proxy IP check (`TRUSTED_PROXY_IPS`), and memory/Redis sliding-window throttling.

---

## 9. Database ER Diagram

```mermaid
erDiagram
    users ||--|| user_profiles : has
    users ||--|| user_preferences : has
    users ||--o{ refresh_tokens : holds
    users ||--o{ audit_events : emits
    users ||--o{ accounts : owns
    account_types ||--o{ accounts : classifies
    accounts ||--o{ transactions : records
    users ||--o{ transactions : owns
    transaction_categories ||--o{ transactions : categorizes
    merchants ||--o{ transactions : normalizes
    users ||--o{ uploaded_documents : uploads
    accounts ||--o{ account_imports : targets
    account_imports ||--o{ transaction_import_rows : stages
    users ||--o{ budgets : configures
    budgets ||--o{ budget_categories : scopes
    users ||--o{ recurring_payment_patterns : tracks
    users ||--o{ anomaly_results : reviews
    users ||--o{ ai_conversations : opens
    ai_conversations ||--o{ ai_messages : contains
    ai_messages ||--o{ ai_tool_execution_logs : audits
    ai_messages ||--o{ ai_evidence_references : cites
    ai_conversations ||--o{ ai_proposals : drafts
```

Managed via **Alembic** (`0001_initial_schema.py`, `0002_sprint_d_ingestion_ocr.py`), ensuring reproducible upgrade, downgrade, and constraint enforcement (`NUMERIC(19, 4)`, ISO 4217 currency checks, unique idempotency indexes).

---

## 10. API Architecture and Important Endpoints

All endpoints live under `/api/v1` and export deterministically to [openapi.v1.json](file:///c:/Users/Prime/Desktop/DD_projects/ArthIQ/packages/contracts/openapi/openapi.v1.json) with unified error envelopes (`{ error: { code, message, details, request_id } }`). Key groups include:
- `/auth/*` (`register`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`, `verify-email`)
- `/users/me` (`GET`, `PATCH`)
- `/accounts` CRUD (`GET`, `POST`, `PATCH`, `DELETE`)
- `/transactions` CRUD, `/summary`, `/search`, `/categories`, `/{id}/history` (`Idempotency-Key` & `expected_updated_at` 409 conflict checks)
- `/imports` (`csv`, `pdf`, `receipt`, row preview/edit, `confirm`, `cancel`, private `documents/{id}`)
- `/budgets` CRUD with active-cycle calculations
- `/ml/*` (`status`, `categorize`, `feedback/category`, `merchants/resolve`, `anomalies`, `recurring`, `forecast`, `budget-overrun`, `insights`)
- `/ai/*` (`conversations` CRUD, `conversations/{id}/messages`, `proposals`, `proposals/{id}/approve`, `proposals/{id}/reject`)

---

## 11. Financial Ledger Design and Correctness Rules

1. **Exact Base-10 Storage**: Money uses Python `Decimal` and `NUMERIC(19, 4)`; binary `float` inputs are rejected.
2. **Typed Cash Flows**: Supports `income`, `expense`, `transfer`, `refund`, `reversal`, and `adjustment`.
3. **Transfer Neutrality**: Internal transfers create paired debit and credit records sharing a `transfer_group_id` and are excluded from gross income and net expenses.
4. **Refund Netting**: Refunds offset gross expenses (`net_expense = gross_expense - total_refunds`).
5. **Separated Balances**: Ledger balance (all posted), available balance (subtracts pending outflows), and reconciled balance (explicitly reconciled entries + opening balance) are never mixed.
6. **Concurrency & Idempotency**: Duplicate retries reuse `Idempotency-Key`; stale updates with outdated `expected_updated_at` fail explicitly with HTTP `409 CONFLICT_STALE_UPDATE`.

---

## 12. Data Ingestion and OCR Pipeline

- **Upload Hardening**: Validates file size (`10 MB` cap), extension whitelist, binary signature blocking (`MZ`, `\x7fELF`, `#!`, `PK\x03\x04`), magic bytes, PDF encryption/page limits (`100` pages), and Pillow image pixel bounds (`40 MP`).
- **Format Parsers**: `csv_parser.py` (Indian date formats, Cr/Dr columns), `pdf_parser.py` (`pypdf`/`pdfplumber` with OCR page fallback), and `ocr_parser.py` (`pytesseract` + preprocessing).
- **Normalisation & Deduplication**: UPI/card narration cleanup, `duplicate_detector.py` (comparing SHA-256 hashes & exact/near ledger matches), explicit `review_required` preview editing, optional reconciliation check against `stated_closing_balance`, and atomic commit via `TransactionService`.

---

## 13. ML Architecture and Model Evaluation

- **Categorization (`ml/`)**: TF-IDF + calibrated LinearSVC / logistic pipeline (`transaction_categorizer` `1.0.0`) with user-override rules priority and unknown thresholding (`0.45`). Verified offline holdout benchmark on **synthetic Indian ledger dataset** (`440` train / `110` holdout samples, `11` classes, recorded in `ml/registry/categorizer_v1.0.0/manifest.json`): accuracy `1.0`, macro F1 `1.0`, holdout log-loss `0.1293`, mean confidence `0.8816`. Because benchmark data is synthetic, production accuracy metrics on live user distributions are intentionally marked unmeasured.
- **Merchant Resolution**: Canonical key normalization (`swiggy`, `zomato`, `uber`, etc.) avoiding ambiguous short collisions.
- **Recurring Detection**: Requires `>= 2` observed cycles with stable interval/amount; single payments are never marked as subscriptions.
- **Anomaly Detection**: Median/MAD amount spikes, 24-hour burst frequency, and novel category checks using neutral `spending_anomaly` terminology.
- **Forecasting & Overrun Risk**: Ridge/baseline daily trend + recurring overlay producing `p10`/`p50`/`p90` bounds only when `>= 14` history days and `>= 5` active expense days exist.

---

## 14. Agentic AI and LangGraph Workflow

`ai/graphs/copilot_graph.py` compiles a deterministic-bounded **LangGraph `StateGraph`**:
`guardrail_input` -> (`blocked_end` | `plan_tools`) -> `execute_tools` (<= 4 authorised calls) -> `proposal_builder` -> `synthesize` -> `END`.
- **Provider Abstraction**: Supports `llm_provider="none"` (`DeterministicGroundedProvider`) for zero-key reproducible execution and `ExternalHTTPProvider` for `openai`, `gemini`, `anthropic`, and `ollama` over `httpx`.
- **Write Gate**: Budget creation intents generate `AIProposal` (`pending_confirmation`) with structured `diff_payload`. Ledger state remains untouched until the user clicks `Approve & Execute` (`POST /api/v1/ai/proposals/{id}/approve`).

---

## 15. RAG / Retrieval and Security Guardrails

- **Tenant-Isolated Retrieval**: `ai/retrieval/knowledge_retriever.py` mixes 5 curated public ArthIQ concept chunks with `owner_user_id == trusted_user_id` document/note chunks **prior** to TF-IDF vectorization, abstaining below `MIN_RETRIEVAL_SCORE = 0.20`.
- **Guardrails**: `inspect_input_prompt` blocks direct instruction overrides, `user_id=`/`other users` probes, SQL/shell injection, secret exfiltration, bank password/OTP prompts, and transfer/payment execution demands. `sanitize_untrusted_text` strips control patterns inside merchant/document snippets.

---

## 16. Android Offline-First Architecture

Implemented in `apps/android/` using React Native + Expo SDK 52:
- **Secure Auth (`tokenStorage.ts`, `AuthContext.tsx`)**: Access/refresh tokens live in hardware-backed `expo-secure-store`, automatically refreshing on `401` and revoking on `logout()`.
- **Offline Queue & Sync (`offlineStore.ts`, `syncEngine.ts`, `LedgerContext.tsx`)**: Tracks `local_draft`, `pending_sync`, `synced`, `sync_failed`, and `conflict` states in `AsyncStorage` using `Idempotency-Key` retries and `expected_updated_at` conflict side-by-side resolution.
- **Privacy Purge**: `purgeOfflineCacheOnLogout()` immediately deletes cached financial ledger snapshots on logout while protecting unsynced offline drafts unless `revokeAll=true`.

---

## 17. Security and Privacy Design

Documented and verified in [SECURITY_AUDIT_REPORT.md](file:///c:/Users/Prime/Desktop/DD_projects/ArthIQ/docs/security/SECURITY_AUDIT_REPORT.md):
- Argon2id hashing, HMAC-hashed rotating refresh tokens, server-side ownership enforcement (`404` on IDOR), trusted proxy validation (`TRUSTED_PROXY_IPS`) preventing `X-Forwarded-For` rate-limit spoofing, global sanitized `500` exception handler, HTTP hardening headers (`nosniff`, `DENY`, `no-store`, attachment sandbox CSP), Next.js `HttpOnly` BFF refresh cookie, `ai_copilot_enabled` privacy consent gate, and optional Redis distributed rate limiting.

---

## 18. Testing Methodology and Actual Results

Full testing strategy in [TESTING_STRATEGY.md](file:///c:/Users/Prime/Desktop/DD_projects/ArthIQ/docs/testing/TESTING_STRATEGY.md):
- Static quality: `ruff`, `mypy`, `tsc --noEmit` (5 workspaces), `validate_env.py`, `verify_contrast.py`, OpenAPI drift check.
- Integration against real **PostgreSQL 18.3**: Backend unit/domain, PG transactions/migrations, Ingestion/OCR, ML, AI safety & LangGraph proposals, and security audit regressions (`pytest`).
- Web: Next.js production build + Playwright end-to-end Chromium browser tests (`full_journey.spec.ts`) covering real UI journeys against FastAPI + PostgreSQL.
- Android: Jest (`@testing-library/react-native`) + Expo `--no-bytecode` bundle export (native APK build noted as blocked by host JDK 25 / requires JDK 17).

---

## 19. Deployment Architecture

- **Containerized Stack (`docker-compose.yml`)**: `pgvector/pgvector:pg16`, `redis:7-alpine`, Python 3.12 FastAPI container (including `tesseract-ocr`, `backend/`, `ml/`, `ai/`), and Node 22 Next.js production server.
- **Readiness Stages**: Detailed local, staging, and production checklists (including `TRUSTED_PROXY_IPS`, `RATE_LIMIT_BACKEND=redis`, `.env.production.example`, backups, and rollback) in [LOCAL_SETUP_AND_DEPLOYMENT.md](file:///c:/Users/Prime/Desktop/DD_projects/ArthIQ/docs/deployment/LOCAL_SETUP_AND_DEPLOYMENT.md).

---

## 20. Limitations and Future Scope

1. Savings Goals CRUD, Counterfactual Purchase Simulator, and PDF/CSV Report Export Center remain intentionally deferred to post-v1 milestones.
2. ML categorization metrics reflect a synthetic Indian benchmark (`440`/`110` split); online precision monitoring on user-accepted vs corrected predictions will enable incremental retraining.
3. Native Android release APK signing requires CI/host JDK 17 and `ANDROID_HOME` (host environment currently runs JDK 25).
4. Consent-based Account Aggregator (AA) integration for automated bank feeds is reserved for regulated institutional compliance phases; password scraping is explicitly prohibited.

---

## 21. Conclusion and Technical References

ArthIQ demonstrates how strict financial correctness (`Decimal`, `NUMERIC(19, 4)`, transfer neutrality, auditability), explainable ML intelligence, bounded tool-grounded LangGraph AI with human approval gates, and cohesive Web + offline-first Android UX can be engineered within a maintainable modular monolith.

### Technical References (Official Documentation & Standards Used)
1. FastAPI Framework Documentation — https://fastapi.tiangolo.com/
2. PostgreSQL Numeric Types & Concurrency Control — https://www.postgresql.org/docs/current/datatype-numeric.html
3. SQLAlchemy 2.x & Alembic Migration Documentation — https://docs.sqlalchemy.org/ and https://alembic.sqlalchemy.org/
4. LangGraph Documentation — https://langchain-ai.github.io/langgraph/
5. Scikit-learn User Guide (LinearSVC, Calibration, TF-IDF) — https://scikit-learn.org/stable/
6. OWASP ASVS & API Security Top 10 — https://owasp.org/
7. Next.js App Router & Expo SDK 52 Documentation — https://nextjs.org/docs and https://docs.expo.dev/
