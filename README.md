# ArthIQ

**Understand Money. Master Decisions.**

[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](backend/requirements.txt)
[![FastAPI 0.162.0](https://img.shields.io/badge/FastAPI-0.162.0-009688?logo=fastapi&logoColor=white)](backend/app/main.py)
[![Next.js 15.1.7](https://img.shields.io/badge/Next.js-15.1.7-111111?logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![Expo SDK 52](https://img.shields.io/badge/Expo-SDK_52-000020?logo=expo&logoColor=white)](apps/android/package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-NUMERIC(19%2C4)-336791?logo=postgresql&logoColor=white)](backend/app/models/base.py)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

ArthIQ is an India-first (`INR` default, `Asia/Kolkata` cycle-aware) personal financial intelligence platform built for students, salaried professionals, and individuals consolidating personal finances. It pairs **authoritative `Decimal` accounting** in PostgreSQL with **Scikit-learn spending intelligence** and a **bounded LangGraph Financial Copilot**.

```text
INGEST  ──►  VERIFY  ──►  UNDERSTAND  ──►  ANALYSE  ──►  PREDICT  ──►  GUIDE  ──►  LEARN FROM FEEDBACK
```

## Contents

- [Why ArthIQ?](#why-arthiq)
- [Core Capabilities](#core-capabilities)
- [Product Walkthrough & Screenshots](#product-walkthrough--screenshots)
- [System Architecture](#system-architecture)
- [AI & ML Engineering](#ai--ml-engineering)
- [Financial Integrity & Security](#financial-integrity--security)
- [Technology Stack](#technology-stack)
- [Implementation Status](#implementation-status)
- [Monorepo Structure](#monorepo-structure)
- [Local Setup & Execution](#local-setup--execution)
- [Testing & Verification](#testing--verification)
- [Documentation Index](#documentation-index)

---

## Why ArthIQ?

Conventional expense trackers display static transaction lists with weak data hygiene, while LLM wrappers often hallucinate totals or blur statistical guesses with factual balances. ArthIQ addresses four recurring engineering gaps in personal finance software:

- **Financial correctness over convenience:** Binary floating-point math drifts over time, internal transfers frequently double-count expenses, and unverified imports silently corrupt balances. ArthIQ derives every balance and cash-flow metric from exact `Decimal` ledger entries.
- **Fact vs. forecast separation:** Historical totals come deterministically from PostgreSQL, whereas ML forecasts explicitly enforce data-sufficiency gates and disclose confidence intervals.
- **Human-in-the-loop ingestion:** Bank CSVs, PDFs, and receipt scans are staged, checked for duplicates, and reconciled against closing balances before touching the ledger.
- **Grounded, non-autonomous AI:** The Copilot retrieves user data exclusively through schema-locked read tools and stages write requests as draft proposals requiring explicit user approval.

---

## Core Capabilities

| Domain | Web Application (`apps/web`) | Android Application (`apps/android`) |
|---|---|---|
| **Authentication & Sessions** | Argon2id registration/login, rotating refresh tokens via `HttpOnly` cookie proxy, Light/Dark theme sync | Registration/login via `expo-secure-store` token persistence, automatic refresh-on-401 retry |
| **Accounts & Ledger** | Multi-account management (savings, bank, cash, wallet, credit card), opening-balance adjustments, paired transfers, refunds, reversals, search, audit history | Accounts list/detail, ledger creation/editing, offline draft queue, connectivity-aware sync, idempotency keys & `409` conflict handling |
| **Document Ingestion & OCR** | CSV (with custom column mapping), PDF (table, spatial, and OCR fallback), and receipt image OCR with `review_required` editing & download | Statement/receipt picking via device storage & camera/gallery, review batch inspection, row editing, discrepancy confirmation |
| **Budgets & Savings Goals** | Dedicated Budgets, Savings Goals, and unified Financial Planning allocation screens | Budget creation, active utilization, and ML overrun alerts (Savings Goals & unified Planning screens are Web-only) |
| **ML Intelligence** | 30-day expense forecasting, spending baseline deltas, anomaly triage, recurring commitments, budget overrun risk, model status disclosure | Overrun alerts, 30-day forecast, recurring patterns, anomaly lists, and spending insights |
| **AI Financial Copilot** | Thread persistence, prompt-injection guardrails, formatted Markdown answers, evidence citations, confirmation-gated budget proposals | Online conversational Q&A, evidence references, and proposal approval/rejection |
| **Exports & Reports** | Client-side Verified Ledger CSV and Executive Cash-Flow Summary CSV exports | Not implemented on Android (Web-only) |

---

## Product Walkthrough & Screenshots

### 01. Financial Overview

![ArthIQ Financial Overview displaying tracked balance, verified income, net expenses, net cash flow, monthly comparison bar chart, and category breakdown donut](docs/screenshots/01-dashboard-overview.png)

The primary financial command center summarizing net position, inflows, refund-netted spending, and category distribution over selectable reporting cycles.

**Key capabilities**
- View aggregate tracked balances alongside verified income, refund-netted expenses, and transfer-neutral net cash flow in a single view.
- Filter metrics across preset reporting windows, launch quick ledger entries, and inspect monthly income-versus-expense bars or category share percentages.
- Separate opening-balance adjustments and self-transfers from period spending so reported savings rates remain distortion-free.

**Engineering:** Computed server-side via [`compute_cashflow_summary`](backend/app/services/financial_engine.py#L182-L250) and rendered in [apps/web/src/app/page.tsx](apps/web/src/app/page.tsx) using BigInt minor-unit helpers and custom SVG charts.

---

### 02. Dashboard Analytics

![ArthIQ Dashboard Analytics displaying daily spending velocity trend, account balance distribution bars, and active budget utilization cards](docs/screenshots/02-dashboard-analytics.png)

Operational cash-flow diagnostics in the lower Overview workspace revealing outflow timing, per-account liquidity, and live budget headroom.

**Key capabilities**
- Switch spending velocity between daily, weekly, and monthly views and hover individual points to isolate unusual outflow spikes.
- Compare active account balances side-by-side (including overdrawn or negative balances) and monitor live utilization across active budget caps.
- Inspect recent verified entries directly below the analytics strip via a slide-out provenance drawer.

**Engineering:** Powered by [SpendingTrendChart.tsx](apps/web/src/components/charts/SpendingTrendChart.tsx), [AccountBalanceBars.tsx](apps/web/src/components/charts/AccountBalanceBars.tsx), and [budget_service.py](backend/app/services/budget_service.py).

---

### 03. Transactions & Ledger

![ArthIQ Transactions and Ledger showing multi-criterion filters, tabular verified entries, type badges, and aligned INR amounts](docs/screenshots/03-transactions-ledger.png)

Searchable ledger workspace for recording, filtering, categorizing, linking, and auditing every verified financial entry.

**Key capabilities**
- Filter across merchant text, transaction type (income, expense, transfer, refund, reversal, adjustment), account, category, amount bounds, and date windows.
- Create paired two-leg internal transfers, link refunds to original purchases, attach categories, or safely soft-void entries.
- Open any row to view an immutable field-level change audit trail protected by optimistic concurrency checks.

**Engineering:** Implemented in [apps/web/src/app/transactions/page.tsx](apps/web/src/app/transactions/page.tsx), [transaction_service.py](backend/app/services/transaction_service.py), and [transactions.py](backend/app/models/transactions.py).

---

### 04. Financial Accounts

![ArthIQ Financial Accounts view showing asset account cards with separated ledger, available, and reconciled balances](docs/screenshots/04-financial-accounts.png)

Dedicated account portfolio distinguishing settled ledger totals, pending availability, and statement-reconciled balances across diverse account types.

**Key capabilities**
- Track savings, bank, current, cash, digital/UPI wallet, credit card, and custom accounts with currency and masked metadata.
- Separate ledger balance (opening adjustment plus posted entries), available balance (factoring pending debits and credit limits), and reconciled balance.
- Inspect per-account transaction history, edit metadata, or archive inactive accounts without removing historical ledger provenance.

**Engineering:** Derived deterministically by [`compute_account_balances`](backend/app/services/financial_engine.py#L121-L179) and [account_service.py](backend/app/services/account_service.py), surfaced on [apps/web/src/app/accounts/page.tsx](apps/web/src/app/accounts/page.tsx) and [AccountsScreen.tsx](apps/android/src/screens/AccountsScreen.tsx).

---

### 05. Document Import & Review

![ArthIQ Import and Documents screen showing statement upload form, import history status badge, and staged batch review rows](docs/screenshots/05-document-import-review.png)

Evidence-first ingestion pipeline where CSV statements, PDF bank statements, and receipt images are parsed, deduplicated, and staged before touching the ledger.

**Key capabilities**
- Upload CSVs (with optional custom column mapping), digital or scanned PDF bank statements, and PNG/JPEG receipt images stored privately via content validation and `SHA-256` hashing.
- Inspect extracted descriptions, dates, amounts, duplicate flags, and OCR confidence inside a staging queue (`review_required`), editing or excluding individual rows as needed.
- Verify computed versus stated closing balances and commit the batch atomically—or cancel it and download the original stored file.

**Engineering:** Orchestrated by [ingestion_service.py](backend/app/services/ingestion_service.py) using [csv_parser.py](backend/app/services/ingestion/csv_parser.py), [pdf_parser.py](backend/app/services/ingestion/pdf_parser.py), [ocr_parser.py](backend/app/services/ingestion/ocr_parser.py), and [duplicate_detector.py](backend/app/services/duplicate_detector.py).

---

### 06. Financial Planning

![ArthIQ Financial Planning screen displaying monthly income allocation, active budget cap progress, savings goal milestones, and upcoming commitments](docs/screenshots/06-financial-planning.png)

Unified monthly allocation workspace connecting verified income, category spending caps, savings goal targets, and detected recurring commitments.

**Key capabilities**
- Measure unallocated monthly cushion remaining after subtracting active budget caps and required monthly savings-goal contributions from verified income.
- Track active cycle consumption and ML overrun risk per budget alongside target dates and contribution progress on savings goals.
- View upcoming recurring payment commitments unlocked automatically once multi-cycle payment history is observed.

**Engineering:** Integrates [planning.py](backend/app/models/planning.py), [budget_service.py](backend/app/services/budget_service.py), and [goal_service.py](backend/app/services/goal_service.py) across `/planning`, `/budgets`, and `/goals`.

---

### 07. ML Intelligence & Forecasting

![ArthIQ ML Intelligence Overview showing verified savings rate, transfer exclusion, refund offsets, rolling spending baseline, and 30-day forecast sufficiency meters](docs/screenshots/07-ml-intelligence-overview.png)

Upper intelligence workspace contrasting retrospective ledger baselines with sufficiency-gated 30-day expense forecasts.

**Key capabilities**
- Inspect verified baseline ratios—savings rate, excluded internal transfers, and refund offsets—computed deterministically alongside rolling 30-day spending shifts.
- Monitor cold-start data-sufficiency meters (observed history span and active expense days) so forecasts are withheld or bounded cleanly when history is sparse.
- Distinguish factual historical ledger figures from versioned quantile expense projections (`p10`/`p50`/`p90` intervals and holdout error metrics when sufficient history exists).

**Engineering:** Built in [FinancialIntelligenceView.tsx](apps/web/src/components/intelligence/FinancialIntelligenceView.tsx), [forecaster.py](ml/models/forecaster.py), and [behaviour_insights.py](ml/models/behaviour_insights.py).

---

### 08. Spending Intelligence & Alerts

![ArthIQ Spending Intelligence Alerts displaying budget overrun prediction, recurring commitment status, and unusual spending activity cards with Confirm and Dismiss actions](docs/screenshots/08-ml-intelligence-alerts.png)

Lower intelligence workspace surfacing actionable overrun probabilities, recurring bills, and explainable spending outliers for user feedback.

**Key capabilities**
- Track projected end-of-cycle spending and overrun risk tiers per active budget by blending current pace, historical category averages, and recurring schedules.
- Review detected multi-cycle recurring commitments across weekly, biweekly, monthly, quarterly, and annual cadences without false singleton promotions.
- Triage statistical spending anomalies—flagged for category median deviations, rare categories, or 24-hour merchant bursts—using explicit **Confirm Unusual** and **Dismiss** feedback controls.

**Engineering:** Implemented in [budget_overrun.py](ml/models/budget_overrun.py), [recurring_detector.py](ml/models/recurring_detector.py), [anomaly_detector.py](ml/models/anomaly_detector.py), and [ml_service.py](backend/app/services/ml_service.py).

---

### 09. AI Financial Copilot

![ArthIQ AI Financial Copilot showing conversation history sidebar, suggested prompts, and grounded Markdown financial breakdown response](docs/screenshots/09-ai-copilot.png)

Conversational financial workspace powered by a bounded LangGraph agent that answers natural-language questions strictly from verified user data and drafts confirmation-gated actions.

**Key capabilities**
- Ask plain-language questions about spending drivers, budgets, goals, anomalies, or forecasts using saved multi-turn threads and context-aware suggested prompts.
- Receive structured Markdown answers formatted safely in React with evidence citations anchored directly to backend account, transaction, budget, and forecast outputs.
- Request budget drafts that stage as pending proposals requiring explicit user approval before modifying any database records.

**Engineering:** Built with [copilot_graph.py](ai/graphs/copilot_graph.py), [ai/tools/registry.py](ai/tools/registry.py), [safety.py](ai/guardrails/safety.py), and [SafeMarkdown.tsx](apps/web/src/components/ui/SafeMarkdown.tsx).

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (Shared Contracts & Design Tokens)"]
        WEB["Next.js 15 Web App\n(React 19, TypeScript)\nHttpOnly Session Proxy"]
        AND["Expo SDK 52 Android App\n(React Native, SecureStore,\nOffline Sync Queue)"]
    end

    subgraph API["FastAPI Modular Monolith (/api/v1)"]
        AUTH["Auth & Rate Limiter\n(Argon2id, HS256 JWT,\nRotating Refresh Families)"]
        LEDGER["Accounts, Transactions,\nBudgets & Goals Services"]
        INGEST["Ingestion & OCR\n(CSV, pdfplumber PDF,\nPillow + Tesseract)"]
        MLSVC["ML Intelligence Service\n(Scikit-learn Pipelines)"]
        AISVC["LangGraph Copilot\n(Guardrails, 10 Read Tools,\nTF-IDF RAG, Proposals)"]
    end

    subgraph Persistence["Authoritative Persistence"]
        PG[("PostgreSQL\nNUMERIC(19,4) Ledger,\nAudit Logs, ML & AI Tables")]
        FS[("Private File Storage\nSHA-256 Verified Uploads\n(Local Filesystem)")]
    end

    subgraph Optional["Configurable / Optional Integrations"]
        LLM["External LLM APIs\n(Gemini / OpenAI / Anthropic / Ollama)\nDefault: Offline Deterministic"]
        REDIS["Redis\n(Optional Distributed Rate Limit)"]
    end

    WEB -->|"/api/auth/session + Bearer JWT"| API
    AND -->|"Bearer JWT + Idempotency-Key"| API

    AUTH --> PG
    LEDGER --> PG
    INGEST --> PG
    INGEST --> FS
    MLSVC --> PG
    AISVC --> LEDGER
    AISVC --> MLSVC
    AISVC --> PG

    AISVC -.->|"When LLM_PROVIDER != none"| LLM
    API -.->|"When RATE_LIMIT_BACKEND = redis"| REDIS
```

**Data flow summary:** Browser clients authenticate through a Next.js `/api/auth/session` route that keeps opaque refresh tokens inside `HttpOnly` cookies while holding short-lived JWTs in memory; Android clients store tokens in `expo-secure-store` and queue offline writes with idempotency keys. FastAPI services enforce server-side user ownership on every request, write financial entries atomically in PostgreSQL, feed ML inference and LangGraph read tools from those verified tables, and gate any AI write action behind explicit user confirmation.

---

## AI & ML Engineering

ArthIQ strictly separates deterministic accounting, traditional machine learning, and generative AI orchestration:

| Component | What It Does | Why It Is Useful | Technical Approach & Reference |
|---|---|---|---|
| **Financial Engine** | Computes account balances, net cash flow, refund offsets, transfer exclusions, and budget usage | Guarantees exact, repeatable accounting totals across Web, Android, and AI tools | Pure Python `Decimal` (`NUMERIC(19,4)`), transfer-pair exclusion, single-currency checks ([financial_engine.py](backend/app/services/financial_engine.py)) |
| **Transaction Categoriser** | Predicts expense/income categories for raw descriptions and user corrections | Cuts manual tagging work while adapting to user feedback | User rule memory + Scikit-learn `FeatureUnion` (`word` + `char_wb` TF-IDF) + `LogisticRegression` + Indian merchant keyword priors ([categorizer.py](ml/models/categorizer.py), [ML Architecture](docs/ml/ML_ARCHITECTURE.md)) |
| **Merchant Normaliser** | Maps noisy UPI/POS strings to canonical merchant identities | Aggregates fragmented merchant names cleanly for budgets and recurring bills | Token cleanup + fuzzy matching with forbidden collision guards e.g., `amazon` vs `amex` ([merchant_resolver.py](ml/models/merchant_resolver.py)) |
| **Anomaly Detector** | Flags unusual transaction amounts, novel categories, and rapid merchant bursts | Highlights outlier outflows with clear explanations without claiming confirmed fraud | Per-category Median + MAD modified Z-scores + `IsolationForest` when sufficient history exists ([anomaly_detector.py](ml/models/anomaly_detector.py)) |
| **Recurring Detector** | Identifies repeating subscription, rent, and bill commitments | Prevents upcoming fixed bills from surprising discretionary budgets | `merchant_key` grouping enforcing `>= 2` cycles and interval/amount stability tolerances ([recurring_detector.py](ml/models/recurring_detector.py)) |
| **Expense Forecaster** | Projects short-horizon expenses with calibrated uncertainty bands | Helps plan upcoming outflows without extrapolating from thin history | Cold-start sufficiency gates (`14`/`5`/`45` days) + `Ridge` calendar seasonality + holdout MAE + residual `p10`/`p50`/`p90` quantiles ([forecaster.py](ml/models/forecaster.py)) |
| **Budget Overrun Predictor** | Estimates end-of-cycle spend and probability of exceeding each active cap | Gives early warning while time remains to adjust discretionary spend | Blends current-cycle daily pace, historical category averages, and scheduled recurring bills ([budget_overrun.py](ml/models/budget_overrun.py)) |
| **LangGraph Copilot** | Orchestrates multi-step reasoning over user questions | Prevents unconstrained LLM loops, raw SQL generation, and tool misuse | Explicit bounded `StateGraph` (`guardrail_input` → `plan_tools` → `execute_tools` [max 4] → `synthesize` → `guardrail_output`) ([copilot_graph.py](ai/graphs/copilot_graph.py), [AI Architecture](docs/ai/AI_AGENT_ARCHITECTURE.md)) |
| **Grounded Tools & Retrieval** | Executes 10 strict-schema read tools and searches scoped documents/concepts | Keeps numeric answers authoritative and explanations tenant-isolated | `_StrictToolInput` (`extra="forbid"`), server-injected `trusted_user_id`, Scikit-learn TF-IDF cosine retrieval with abstention threshold ([ai/tools/registry.py](ai/tools/registry.py), [knowledge_retriever.py](ai/retrieval/knowledge_retriever.py)) |
| **Human-Confirmed Proposals** | Stages AI-suggested changes (such as drafting a budget) for review | Ensures AI can assist with planning without silently mutating user records | Persists `AIProposal` in `pending_confirmation`; executes only via authenticated approve endpoint ([copilot_graph.py](ai/graphs/copilot_graph.py)) |

---

## Financial Integrity & Security

- **Exact Money Representation:** Monetary amounts use Python `Decimal` (`ROUND_HALF_UP`), string-encoded JSON decimals, and `NUMERIC(19, 4)` PostgreSQL columns with ISO 4217 currency validation (`INR` default).
- **Transfer & Refund Correctness:** Paired transfers linked by `transfer_group_id` are excluded from gross income and expense calculations; refunds net directly against gross spending and category totals.
- **Idempotency & Concurrency:** Transaction creation honors `Idempotency-Key` headers; updates support `expected_updated_at` optimistic concurrency (`409 Conflict` on stale edits); statement uploads record `SHA-256` digests and row fingerprints.
- **Auditability & Staging:** Every transaction edit logs a `TransactionHistory` diff, security/financial mutations emit redacted `AuditEvent` entries, and statement imports remain in `review_required` until reconciled and confirmed.
- **Authentication & Sessions:** Passwords hash with `Argon2id`; API calls require `15m` HS256 JWT access tokens backed by `14d` opaque rotating refresh tokens with family-wide replay revocation.
- **Strict Tenant Isolation & Rate Limits:** Private queries derive identity exclusively from `Depends(get_current_user)` (cross-user IDOR and document isolation verified in regression tests), while sliding-window rate limits protect auth, upload, and AI routes.
- **AI Safety Boundaries:** Input/output guardrails filter prompt-injection, cross-tenant probes, SQL/shell injection, secret patterns, and prohibited payment/password requests; privacy settings allow disabling AI assistance anytime. See [Security Audit Report](docs/security/SECURITY_AUDIT_REPORT.md) for verified findings and scope.

---

## Technology Stack

| Group | Verified Technologies & Pinned Versions |
|---|---|
| **Web** | Next.js `15.1.7`, React `19.0.0`, TypeScript `5.7.3`, `@arthiq/design-tokens` CSS/JS tokens |
| **Android** | React Native `0.76.7`, Expo `~52.0.35`, React Navigation `^7.0.0`, `expo-secure-store`, `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`, `expo-document-picker`, `expo-image-picker` |
| **Backend** | Python `3.12+` (CI `3.12`), FastAPI `0.162.0`, Uvicorn `0.54.0`, Pydantic `2.14.2`, SQLAlchemy `2.1.6`, Alembic `1.14.1`, `psycopg[binary]` `3.2.13`, `orjson` `3.11.9` |
| **Database** | PostgreSQL (`pgvector/pgvector:pg16` Docker image; compatible with PostgreSQL 16–18); Redis `5.2.1` client (`redis:7-alpine`) & Celery `5.4.0` configured optional |
| **Machine Learning** | Scikit-learn `1.8.0`, NumPy `2.5.5`, Pandas `2.3.3`, SciPy `1.17.1`, Joblib `1.6.0` |
| **Agentic AI** | LangGraph `0.6.11`, LangChain Core `0.3.86`, `httpx` `0.28.1` (default offline deterministic provider; optional Gemini/OpenAI/Anthropic/Ollama HTTP adapters) |
| **Document Processing and OCR** | `pdfplumber` `0.11.6`, `pypdf` `5.4.0`, `pytesseract` `0.3.13`, Pillow `12.1.0`, Tesseract OCR binary |
| **Security** | `argon2-cffi` `23.1.0`, `PyJWT` `2.10.1` |
| **Testing and Tooling** | `pytest` `9.2.0`, `pytest-asyncio` `1.3.0`, `ruff` `0.8.4`, `mypy` `1.14.1`, Playwright `^1.66.1`, Jest `~29.7.0`, `@testing-library/react-native` `12.9.0`, GitHub Actions CI |

---

## Implementation Status

- **Implemented & Verified:**
  Core identity & rotating-session auth; Web `HttpOnly` refresh proxy; user-isolated PostgreSQL `NUMERIC(19,4)` ledger (accounts, transactions, transfers, refunds, reversals, audit history, idempotency, optimistic concurrency); CSV, PDF (tables, spatial layout, OCR fallback), and receipt image OCR ingestion with duplicate & balance-reconciliation review; Budgets and Savings Goals APIs + UI; Scikit-learn categorization, merchant normalization, anomaly detection, recurring detection, forecasting, and overrun risk; bounded LangGraph Copilot with 10 read tools, guardrails, TF-IDF retrieval, and human-approved proposals; Next.js web routes + client CSV/summary exports on `/reports`; Expo Android app with offline queue and sync engine (Jest + Expo JS bundle export).
- **Configurable / Partial:**
  External LLM providers (`LLM_PROVIDER=gemini|openai|anthropic|ollama`) require valid runtime API keys or local Ollama, defaulting to offline `DeterministicGroundedProvider`; distributed Redis rate limiting requires `RATE_LIMIT_BACKEND=redis` and a running Redis server (defaults to in-memory); `generated_reports` ORM tables exist without a `/api/v1/reports` backend router while `/reports` generates CSV/summary exports client-side; `NotificationDispatcher` logs verification/reset dispatch metadata safely rather than sending live SMTP/SES emails.
- **Planned / Post-v1:**
  S3 private document storage adapter (`storage_backend="s3"` currently placeholders alongside implemented local filesystem storage); PostgreSQL `pgvector` embedding similarity at runtime (`init.sql` enables `vector`, while current retrieval uses TF-IDF cosine scoring); native Android APK/AAB binary compilation; consent-based Account Aggregator (AA) bank feeds and counterfactual purchase simulations.

---

## Monorepo Structure

```text
ArthIQ/
├── .github/workflows/ci.yml   # Lint, typecheck, OpenAPI diff, contrast, pytest, and Android Jest checks
├── apps/
│   ├── web/                   # Next.js 15 App Router web frontend and /api/auth/session proxy
│   └── android/               # Expo SDK 52 React Native Android client and offline sync engine
├── backend/
│   ├── app/                   # FastAPI v1 routers, SQLAlchemy models, repositories, schemas, security & services
│   ├── migrations/            # Alembic schema migrations
│   └── tests/                 # Backend, auth, financial engine, ingestion, security & Postgres integration suites
├── ml/                        # Scikit-learn models, training, evaluation, inference engine & versioned registry
├── ai/                        # LangGraph graph, 10 read tools, guardrails, TF-IDF retriever & LLM providers
├── packages/                  # Shared @arthiq/api-client, shared-types, design-tokens, contracts & brand-assets
├── infrastructure/            # Dockerfiles, Postgres/pgvector init SQL, Redis config & deployment notes
├── scripts/                   # Env validation, OpenAPI export, idempotent seed script & contrast verifier
└── docs/                      # Architecture, ADRs, schema/ER docs, ML/AI specs, security audit & screenshots
```

---

## Local Setup & Execution

### Prerequisites
- **Node.js** `>= 20.11.0` and **npm** `>= 10.0.0`
- **Python** `>= 3.12`
- **PostgreSQL** `16+` on port `5432` (or **Docker Desktop** using `docker-compose.yml`)
- **Tesseract OCR** *(required only for receipt OCR and scanned-PDF OCR fallback; Windows lookup defaults to `C:\Program Files\Tesseract-OCR\tesseract.exe` or `TESSERACT_CMD` in `.env`)*

### 1. Clone and Configure Environment

Working directory: repository root (`ArthIQ`)

```powershell
git clone <repository-url> ArthIQ
cd ArthIQ
Copy-Item .env.example .env
```

Edit `.env` to set a 32+ character `JWT_SECRET_KEY` (for example via `python -c "import secrets; print(secrets.token_urlsafe(48))"`) and update `POSTGRES_PASSWORD` / `DATABASE_URL` for your local PostgreSQL instance. Keep `LLM_PROVIDER=none` to run the Copilot offline, or configure an external provider key server-side.

### 2. Install Workspace and Backend Dependencies

Working directory: repository root (`ArthIQ`), then `ArthIQ\backend`

```powershell
npm install --workspaces --include-workspace-root

cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt -r requirements-dev.txt
cd ..
```

### 3. Start PostgreSQL, Validate Config, Migrate, and Seed

Working directory: repository root (`ArthIQ`)

```powershell
# Start PostgreSQL via Docker (or verify your local Windows PostgreSQL service is running)
docker compose up -d postgres

# Validate configuration without modifying database state
backend\.venv\Scripts\python.exe scripts\validate_env.py

# Run migrations and idempotent reference-data seeding
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
cd ..
backend\.venv\Scripts\python.exe scripts\seed_dev.py
```

### 4. Start Backend and Web Frontend (Two Terminals)

Terminal 1 — **FastAPI backend** (working directory: repository root `ArthIQ`, so `.env`, `ml/`, and `ai/` resolve cleanly):

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Terminal 2 — **Next.js web app** (working directory: repository root `ArthIQ`):

```powershell
npm --workspace @arthiq/web run dev
```

*(For production mode, run `npm --workspace @arthiq/web run build` followed by `npm --workspace @arthiq/web run start`.)*

- **Web App:** `http://localhost:3000`
- **Backend Health:** `http://127.0.0.1:8000/api/v1/health`
- **Swagger UI (`development` / `test`):** `http://127.0.0.1:8000/docs`

### Optional: Android Client (Expo)

Working directory: `ArthIQ\apps\android` (default Android emulator API base in `.env.example`: `http://10.0.2.2:8000/api/v1`):

```powershell
cd apps\android
npx expo start --android
```

---

## Testing & Verification

```powershell
# Backend, ML & AI lint, formatting & strict typing (working directory: ArthIQ\backend)
cd backend
.\.venv\Scripts\python.exe -m ruff check app tests ..\ml ..\ai
.\.venv\Scripts\python.exe -m ruff format --check app tests ..\ml ..\ai
$env:MYPYPATH = ".."
.\.venv\Scripts\python.exe -m mypy --config-file pyproject.toml app ..\ml ..\ai

# Pytest suite across backend, ML & AI (working directory: ArthIQ\backend; set ARTHIQ_TEST_DATABASE_URL for Postgres tests)
.\.venv\Scripts\python.exe -m pytest -v
cd ..

# Environment & design-token WCAG contrast checks (working directory: ArthIQ)
backend\.venv\Scripts\python.exe scripts\validate_env.py
backend\.venv\Scripts\python.exe scripts\verify_contrast.py

# TypeScript checks across all 5 workspaces (working directory: ArthIQ)
npm run typecheck

# Web production build & Playwright E2E suite (working directory: ArthIQ; E2E requires PostgreSQL, FastAPI & Next.js)
npm --workspace @arthiq/web run build
npm --workspace @arthiq/web run test:e2e

# Android Jest unit/flow tests & production JS bundle export (working directory: ArthIQ)
npm --workspace @arthiq/android test -- --runInBand
cd apps\android
npx expo export --platform android
cd ..\..
```

---

## Documentation Index

- **Product:** [Documentation Hub](docs/README.md) · [PRD](docs/product/PRD.md) · [Software Requirements](docs/product/SOFTWARE_REQUIREMENTS.md) · [User Journeys](docs/product/USER_JOURNEYS.md) · [Final-Year Project Report](docs/project/FINAL_YEAR_PROJECT_REPORT.md) · [Demo Walkthrough](docs/project/DEMO_WALKTHROUGH.md) · [Presentation Outline](docs/project/PRESENTATION_OUTLINE.md)
- **Architecture:** [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) · [Architecture Decisions (ADRs)](docs/architecture/ARCHITECTURE_DECISIONS.md) · [Financial Domain](docs/architecture/FINANCIAL_DOMAIN.md) · [Ingestion Pipeline](docs/architecture/INGESTION_PIPELINE.md) · [Roadmap](docs/architecture/ROADMAP.md)
- **API and Database:** [API Overview](docs/api/API_OVERVIEW.md) · [Database Design Overview](docs/database/DATABASE_DESIGN_OVERVIEW.md) · [Schema & ER Diagrams](docs/database/DATABASE_SCHEMA_AND_ER.md)
- **AI and ML:** [ML Architecture](docs/ml/ML_ARCHITECTURE.md) · [AI Agent Architecture](docs/ai/AI_AGENT_ARCHITECTURE.md)
- **Security:** [Security Requirements](docs/security/SECURITY_REQUIREMENTS.md) · [Security Audit Report](docs/security/SECURITY_AUDIT_REPORT.md)
- **Design:** [Design System](docs/design/DESIGN_SYSTEM.md) · [Brand Guidelines](docs/design/BRAND_GUIDELINES.md) · [Design Decisions](docs/design/DESIGN_DECISIONS.md) · [Information Architecture](docs/design/INFORMATION_ARCHITECTURE.md) · [Responsive Design](docs/design/RESPONSIVE_DESIGN.md) · [Visual QA Report](docs/design/VISUAL_QA_REPORT.md)
- **Testing:** [Testing Strategy](docs/testing/TESTING_STRATEGY.md)
- **Deployment:** [Local Setup & Deployment](docs/deployment/LOCAL_SETUP_AND_DEPLOYMENT.md)
