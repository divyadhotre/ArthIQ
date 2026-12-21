# ArthIQ

**Understand Money. Master Decisions.**

[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](backend/requirements.txt)
[![FastAPI 0.162.0](https://img.shields.io/badge/FastAPI-0.162.0-009688?logo=fastapi&logoColor=white)](backend/app/main.py)
[![Next.js 15.1.7](https://img.shields.io/badge/Next.js-15.1.7-111111?logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![Expo SDK 52](https://img.shields.io/badge/Expo-SDK_52-000020?logo=expo&logoColor=white)](apps/android/package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-NUMERIC(19%2C4)-336791?logo=postgresql&logoColor=white)](backend/app/models/base.py)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

ArthIQ is an India-first (`INR` default, `Asia/Kolkata` cycle-aware) personal financial intelligence platform designed for students, salaried professionals, and individuals managing personal finances. It transforms bank statements, receipt images, and ledger entries into deterministic cash-flow accounting, calibrated short-horizon forecasts, spending diagnostics, and human-confirmed decision support.

Unlike basic expense trackers that rely on floating-point sums or let an LLM invent balances, ArthIQ cleanly separates **authoritative `Decimal` accounting** in PostgreSQL from **Scikit-learn inference pipelines** and a **bounded LangGraph Financial Copilot**.

```text
INGEST  ──►  VERIFY  ──►  UNDERSTAND  ──►  ANALYSE  ──►  PREDICT  ──►  GUIDE  ──►  LEARN FROM FEEDBACK
```

---

## Table of Contents

- [Feature Implementation Status](#feature-implementation-status)
- [Product Walkthrough & Screenshots](#product-walkthrough--screenshots)
  - [1. Financial Overview](#1-financial-overview)
  - [2. Dashboard Analytics](#2-dashboard-analytics)
  - [3. Transactions & Ledger](#3-transactions--ledger)
  - [4. Financial Accounts](#4-financial-accounts)
  - [5. Document Import & Review](#5-document-import--review)
  - [6. Financial Planning](#6-financial-planning)
  - [7. ML Intelligence & Forecasting](#7-ml-intelligence--forecasting)
  - [8. Spending Intelligence & Alerts](#8-spending-intelligence--alerts)
  - [9. AI Financial Copilot](#9-ai-financial-copilot)
- [AI & ML Engineering Architecture](#ai--ml-engineering-architecture)
  - [1. Deterministic Financial Calculations](#1-deterministic-financial-calculations)
  - [2. Machine Learning Intelligence Engine](#2-machine-learning-intelligence-engine)
  - [3. Bounded LangGraph Copilot & Safety Guardrails](#3-bounded-langgraph-copilot--safety-guardrails)
- [Technical Architecture](#technical-architecture)
- [Financial Integrity & Security](#financial-integrity--security)
- [Technology Stack](#technology-stack)
- [Monorepo Structure](#monorepo-structure)
- [Local Setup & Execution Guide (Windows PowerShell)](#local-setup--execution-guide-windows-powershell)
- [Testing & Verification](#testing--verification)
- [Documentation Index](#documentation-index)

---

## Feature Implementation Status

To keep engineering claims transparent, repository capabilities are grouped below by actual verified state:

| Status | Modules & Capabilities |
| :--- | :--- |
| **Implemented & Verified** | Argon2id authentication + rotating refresh-token families; Web `HttpOnly` cookie session proxy; user-isolated PostgreSQL `NUMERIC(19,4)` ledger (accounts, transactions, paired transfers, refunds, reversals, history audit log, idempotency keys, `expected_updated_at` concurrency); CSV/PDF/PNG OCR ingestion with `review_required` staging & reconciliation checks; Budgets & Savings Goals APIs + UI; Scikit-learn TF-IDF categorizer, merchant resolver, Median+MAD/`IsolationForest` anomaly detector, cadence recurring detector, `Ridge` quantile forecaster & overrun predictor; bounded LangGraph Copilot with 10 schema-locked read tools, guardrails & `AIProposal` approval gate; Next.js web app (all primary routes + CSV/Summary client exports in `/reports`); Expo Android app with offline sync queue (verified via Jest & JS bundle export). |
| **Environment-Configurable / Partial** | **External LLM adapters** (`gemini`, `openai`, `anthropic`, `ollama` in `ai/providers/http_adapters.py`) — offline `DeterministicGroundedProvider` is active by default when `LLM_PROVIDER=none`; **Redis rate limiter** (`RATE_LIMIT_BACKEND=redis` in `rate_limit.py`) — process-local in-memory sliding window is default; **Reports persistence** (`/reports` generates CSV/summary downloads client-side from verified endpoints, while `generated_reports` ORM tables exist without a `/api/v1/reports` router); **Email notifications** (`NotificationDispatcher` logs verification/reset token dispatches cleanly without raw tokens rather than sending live SMTP/SES mail). |
| **Planned / Post-v1** | Live S3 object-storage backend (`storage_backend="s3"` placeholder alongside implemented `local` private storage); PostgreSQL `pgvector` embedding search at runtime (current RAG uses Scikit-learn TF-IDF cosine scoring while `init.sql` provisions `pgvector`); native Android APK/AAB binary compilation via Gradle; consent-based Account Aggregator (AA) bank feeds & counterfactual simulation endpoints. |

---

## Product Walkthrough & Screenshots

### 1. Financial Overview

![Financial Overview](docs/screenshots/01-dashboard-overview.png)

**What you're seeing:**
The main `/overview` (`localhost:3000`) dashboard displaying four headline KPI cards (`Tracked Balance ₹56,118` across `2 active account(s)`, `Verified Income ₹50,000`, `Net Expenses ₹53,882` with `Refunds netted: ₹399`, and `Net Cash Flow -₹3,882` showing `Savings rate -7.7600%` and `Transfers excluded: ₹0`), paired with the `Income vs Expenses (Monthly)` grouped bar chart (`2026-12` hover tooltip) and the `Expense Category Breakdown` donut chart (`Uncategorized 96%`, `Rent & Utilities 4%`, `Dining & Food Delivery 0%`). Header controls include `Current Cycle` / `30D` / `90D` / `FY 26-27` filters, `+ Log entry`, and the `Dark Mode` toggle.

**What happens here:**
Selecting a window dispatches parallel authenticated requests to `GET /api/v1/accounts`, `GET /api/v1/transactions`, `GET /api/v1/transactions/summary`, `GET /api/v1/transactions/categories`, and `GET /api/v1/budgets`. All income, refund-netting, transfer-exclusion, and savings-rate math is computed server-side in Python `Decimal`, while UI charts sum decimal strings with BigInt minor-unit helpers (`sumDecimalStrings`) rather than JavaScript floating-point numbers. Users can also open the quick-entry dialog via `+ Log entry`.

**Why it matters:**
Many trackers overstate income and spending by counting account-to-account transfers or opening balances as monthly cash flow. Explicitly separating transfers, adjustments, and refunds gives an honest view of true surplus and category share.

**Engineering evidence:** [apps/web/src/app/page.tsx](apps/web/src/app/page.tsx) · [CashFlowBarChart.tsx](apps/web/src/components/charts/CashFlowBarChart.tsx) · [CategoryDonutChart.tsx](apps/web/src/components/charts/CategoryDonutChart.tsx) · [`compute_cashflow_summary`](backend/app/services/financial_engine.py#L182-L250) · [test_financial_engine.py](backend/tests/test_financial_engine.py)

---

### 2. Dashboard Analytics

![Dashboard Analytics](docs/screenshots/02-dashboard-analytics.png)

**What you're seeing:**
The analytical lower half of the Overview screen (`localhost:3000`, `90D` window active) featuring three operational panels: `Spending Velocity Trend` (interactive SVG line/area chart with `Daily`, `Weekly`, and `Monthly` toggles, displaying a spike near `12-10` and hover readout `12-19 · Outflow: ₹1,353`), `Account Balance Distribution` (`Bank Of Badoda of saving` at `-₹31,557` vs `HDFC` at `₹87,676`), and `Budget Utilization Summary` (`food` cap at `₹204 of ₹1,000` / `20.4000%` utilization), followed directly below by `Recent Verified Transactions`.

**What happens here:**
Users switch between `Daily`, `Weekly`, and `Monthly` velocity aggregation and hover data points to inspect exact outflow dates, jump straight to account or budget management (`Manage →`, `Manage Budgets`), and click recent entries to open the transaction audit drawer. Budget utilization percentages come directly from `BudgetService` (`spent_amount`, `limit_amount`, `utilization_pct`, `is_alert_triggered`, `is_exceeded`).

**Why it matters:**
Monthly totals alone hide *when* cash left (e.g., a one-off fee spike) and *which* account absorbed it. Pairing outflow timing with per-account balance bars and live budget consumption highlights liquidity stress before a category cap breaks.

**Engineering evidence:** [apps/web/src/app/page.tsx](apps/web/src/app/page.tsx#L470-L640) · [SpendingTrendChart.tsx](apps/web/src/components/charts/SpendingTrendChart.tsx) · [AccountBalanceBars.tsx](apps/web/src/components/charts/AccountBalanceBars.tsx) · [`compute_budget_consumption`](backend/app/services/financial_engine.py#L285-L319) · [budget_service.py](backend/app/services/budget_service.py)

---

### 3. Transactions & Ledger

![Transactions & Ledger](docs/screenshots/03-transactions-ledger.png)

**What you're seeing:**
The `/transactions` ledger view (`Transactions & Ledger`) showing the `+ Add transaction` button, a multi-criterion filter bar (`Search`, `Transaction Type`, `Account`, `Category`, `From` and `To` dates, `Reset`), and a dense tabular ledger displaying `Date`, `Merchant & Description`, `Category`, `Type / Status` pill badges (`refund`, `expense`, `adjustment`), and tabular signed INR amounts (`+₹399.00`, `-₹874.00`, `-₹479.85`, and `₹50,000.00` opening-balance adjustments).

**What happens here:**
Every search, type, account, category, amount, and date filter queries `GET /api/v1/transactions` with pagination. Creating entries (`POST /api/v1/transactions`) supports `Idempotency-Key` deduplication, paired two-leg internal transfers (`transfer_group_id`), linked refunds (`linked_transaction_id`), and voiding (`DELETE /api/v1/transactions/{id}`). Clicking any row opens an inspection drawer showing change history (`TransactionHistory`) and allows metadata edits protected by optimistic concurrency (`expected_updated_at` returning HTTP `409` on stale updates).

**Why it matters:**
Financial analysis is only as trustworthy as the underlying ledger. Keeping provenance (`manual`, `csv_import`, `pdf_import`, `receipt_ocr`, `opening_balance`), immutable audit trails, and conflict-safe editing ensures totals never silently drift.

**Engineering evidence:** [apps/web/src/app/transactions/page.tsx](apps/web/src/app/transactions/page.tsx) · [TransactionsScreen.tsx](apps/android/src/screens/TransactionsScreen.tsx) · [transactions.py](backend/app/api/v1/transactions.py) · [transaction_service.py](backend/app/services/transaction_service.py) · [test_accounts_and_transactions.py](backend/tests/test_accounts_and_transactions.py)

---

### 4. Financial Accounts

![Financial Accounts](docs/screenshots/04-financial-accounts.png)

**What you're seeing:**
The `/accounts` screen (`Financial Accounts`) with `Show archived` and `+ New account` header actions, rendering two active account cards: `Bank Of Badoda of saving` (`Savings Bank Account · Cash ••4812`, `asset` badge, `Ledger Balance -₹31,557.85`, `Available -₹31,557.85`, `Reconciled ₹0.00`) and `HDFC` (`Bank Account · HDFC_bank`, `asset` badge, `Ledger Balance ₹87,676.00`, `Available ₹87,676.00`, `Reconciled ₹0.00`), each with `Inspect history`, `Edit`, and `Archive` actions.

**What happens here:**
Creating an account (`POST /api/v1/accounts`) records any non-zero opening balance as an immutable `adjustment` entry (`source="opening_balance"`) rather than fake income. `AccountService` derives `ledger_balance`, `available_balance` (deducting pending debits and factoring `credit_limit` on credit cards), and `reconciled_balance` from ledger rows via `compute_account_balances()`. Users can inspect account-scoped transactions in a slide-out drawer, update metadata, or archive inactive accounts without losing historical ledger integrity.

**Why it matters:**
Separating ledger, available, and reconciled balances prevents confusion between settled bank funds, pending outflows, and credit-card limits while keeping every rupee traceable to transaction history.

**Engineering evidence:** [apps/web/src/app/accounts/page.tsx](apps/web/src/app/accounts/page.tsx) · [AccountsScreen.tsx](apps/android/src/screens/AccountsScreen.tsx) · [accounts.py](backend/app/api/v1/accounts.py) · [account_service.py](backend/app/services/account_service.py) · [`compute_account_balances`](backend/app/services/financial_engine.py#L121-L179)

---

### 5. Document Import & Review

![Document Import & Review](docs/screenshots/05-document-import-review.png)

**What you're seeing:**
The `/imports` workspace (`Import & Documents`) split into a left ingestion sidebar (`Upload Statement or Receipt` supporting `CSV Bank Statement`, `PDF Bank Statement`, and `Receipt Image`, target account selector, optional closing balance, custom CSV column mapper, and `Import History` showing `arthiq_small_budget_bills.csv` at `3 rows · 0 committed` with a `review_required` badge) and a right `Review Batch` panel (`csv_parser:utf-8-sig`, `SHA-256` hash prefix, `Download original`, `Cancel import`, `Confirm & Commit`, and three staged expense rows with `Edit row` / `Exclude row` buttons).

**What happens here:**
Uploaded files undergo magic-byte, extension, size, and archive-disguise validation (`validate_upload_content`), receive a `SHA-256` digest, and are stored privately outside public web directories. `csv_parser.py` normalizes encodings and Indian headers, `pdf_parser.py` extracts tables via `pdfplumber` with word-boundary column checks (`\bdr\b`/`\bcr\b`), spatial XY clustering, split-line joining, and Tesseract OCR fallback, and `ocr_parser.py` extracts receipt totals/taxes/dates via Pillow + Tesseract. `duplicate_detector.py` checks file/row collisions, and nothing reaches the main ledger until the user confirms via `POST /api/v1/imports/{id}/confirm` (requiring acknowledgement if a stated closing balance discrepancy exists).

**Why it matters:**
Real-world Indian bank statements and thermal receipts routinely contain multi-line narrations, irregular spacing, or duplicates. Mandatory staging + duplicate/reconciliation review eliminates silent ledger corruption while preserving downloadable original evidence.

**Engineering evidence:** [apps/web/src/app/imports/page.tsx](apps/web/src/app/imports/page.tsx) · [ingestion_service.py](backend/app/services/ingestion_service.py) · [csv_parser.py](backend/app/services/ingestion/csv_parser.py) · [pdf_parser.py](backend/app/services/ingestion/pdf_parser.py) · [ocr_parser.py](backend/app/services/ingestion/ocr_parser.py) · [test_ingestion_and_ocr.py](backend/tests/test_ingestion_and_ocr.py) · [test_goals_and_qa_fixes.py](backend/tests/test_goals_and_qa_fixes.py)

---

### 6. Financial Planning

![Financial Planning](docs/screenshots/06-financial-planning.png)

**What you're seeing:**
The `/planning` workspace (`Financial Planning`) displaying four top allocation KPIs (`Month Income ₹50,000`, `Allocated Caps ₹1,000`, `Goal Target Pace ₹2,500`, `Unallocated Cushion +₹46,500`), a `Monthly Budget Allocation` card (`food · Dining & Food Delivery · monthly`, `20.4% used`, `Remaining: ₹796`, `Cap: ₹1,000 · Risk 1%`), a `Savings Goal Milestones` card (`mission_shopping`, `Due 2027-03-31 (100d left)`, `0.0% funded`, `Saved ₹0 / ₹10,000`, `Needed/mo: ₹2,500`), and an `Upcoming Financial Commitments` panel showing `Est. recurring: ₹0` with a clear notice that `>= 2` consistent payment cycles are required before commitments unlock.

**What happens here:**
The page combines deterministic summaries from `/api/v1/transactions/summary`, active category caps from `/api/v1/budgets`, goal contribution pace from `/api/v1/goals`, and ML outputs from `/api/v1/ml/budget-overrun` and `/api/v1/ml/recurring`. Dedicated management routes (`/budgets` and `/goals`) handle budget creation/editing/archival and goal contributions (`POST /api/v1/goals/{id}/contributions`), updating goal progress without inventing fake cash or mutating bank account balances.

**Why it matters:**
Budgets, savings targets, and recurring commitments draw from the same paycheck. Combining them into a live unallocated-cushion calculation lets users verify immediately whether their savings goals and spending caps are realistic for current monthly income.

**Engineering evidence:** [apps/web/src/app/planning/page.tsx](apps/web/src/app/planning/page.tsx) · [budgets/page.tsx](apps/web/src/app/budgets/page.tsx) · [goals/page.tsx](apps/web/src/app/goals/page.tsx) · [budget_service.py](backend/app/services/budget_service.py) · [goal_service.py](backend/app/services/goal_service.py) · [test_goals_and_qa_fixes.py](backend/tests/test_goals_and_qa_fixes.py)

---

### 7. ML Intelligence & Forecasting

![ML Intelligence & Forecasting](docs/screenshots/07-ml-intelligence-overview.png)

**What you're seeing:**
The upper `/intelligence` workspace (`Financial Intelligence`) featuring an `Intelligence Summary` banner (`Budgets within safe range`, `Deep-dive in Copilot →`), three verified baseline KPI cards (`Verified Savings Rate -7.7600%`, `Internal Transfers Excluded ₹0.00`, `Refund Offsets Applied +₹399.00`), the `Spending baseline is forming.` card (rolling 30-day `₹53,881` vs prior 30-day `₹0`, `Weekend spending 9.4400%`, `recurring commitments 0.0000%`, expandable category deltas), and the `30-Day Expense Forecast` panel (`limited_baseline` badge, Data Sufficiency bars showing `History window span (days): 21 / 14` and `Active expense days recorded: 13 / 5`).

**What happens here:**
The screen explicitly divides **deterministic ledger ratios** (savings rate, transfer exclusions, refund netting, 30-day category deltas) from **ML predictions** (`GET /api/v1/ml/forecast`). Inside `ml/models/forecaster.py`, the forecaster enforces strict cold-start thresholds: `< 14` span days or `< 5` active expense days triggers `insufficient_history` and withholds extrapolation; `14–44` days produces a conservative `limited_baseline` band; and `>= 45` days unlocks `Ridge(alpha=2.0)` regression over calendar seasonality features (`day_idx`, `is_weekend`, `is_cycle_start`, `is_month_end`), reporting a 7-day holdout `backtest_daily_mae` alongside calibrated `p10`/`p50`/`p90` intervals.

**Why it matters:**
Showing a confident 30-day curve on sparse transaction history misleads users. Auditing data sufficiency meters alongside exact historical baselines ensures users always know which numbers are ledger facts and which are statistical projections.

**Engineering evidence:** [FinancialIntelligenceView.tsx](apps/web/src/components/intelligence/FinancialIntelligenceView.tsx) · [forecaster.py](ml/models/forecaster.py) · [behaviour_insights.py](ml/models/behaviour_insights.py) · [ml_service.py](backend/app/services/ml_service.py) · [test_ml_pipelines.py](ml/tests/test_ml_pipelines.py)

---

### 8. Spending Intelligence & Alerts

![Spending Intelligence & Alerts](docs/screenshots/08-ml-intelligence-alerts.png)

**What you're seeing:**
The lower `/intelligence` workspace highlighting three diagnostic panels: `Budget Overrun Intelligence` (`food`: `Spent ₹204 · Projected ₹301`, `1% risk` badge with natural-language pace breakdown), `Recurring Payment Commitments` (`No multi-cycle commitments detected yet`), and `Unusual Spending Activity` listing three `high`-severity alerts (`uphar · ₹204`, `UPI payment - Electricity Bill · ₹2,140`, and `collage fees · ₹40,000` explained as `45.8x higher than typical median (INR 874.00) for category 'uncategorized'`), each with **Confirm Unusual** and **Dismiss** buttons.

**What happens here:**
- `predict_budget_overrun` (`GET /api/v1/ml/budget-overrun`) blends current-cycle daily spend (60%) with historical category daily average (40%) plus scheduled recurring bills to compute projected total spend and overrun probability.
- `detect_recurring_patterns` (`GET /api/v1/ml/recurring`) requires `>= 2` stable cycles across weekly/biweekly/monthly/quarterly/annual windows before promoting a commitment.
- `detect_spending_anomalies` (`GET /api/v1/ml/anomalies`) evaluates per-category Median + MAD (`1.4826 * MAD`) Z-scores, rare-category novelty, 24h merchant bursts (`>= 3` txns), and `IsolationForest` (`>= 15` txns). Clicking **Confirm Unusual** or **Dismiss** persists feedback via `POST /api/v1/ml/anomalies/{id}/resolve` into `AnomalyResult` and `PredictionFeedback`.

**Why it matters:**
Plain amount thresholds miss category context and flood users with false positives on planned bills. Explaining *why* an item was flagged—and recording user confirmation or dismissal—turns outlier detection into a calm review loop without making false fraud claims.

**Engineering evidence:** [FinancialIntelligenceView.tsx](apps/web/src/components/intelligence/FinancialIntelligenceView.tsx#L390-L660) · [budget_overrun.py](ml/models/budget_overrun.py) · [recurring_detector.py](ml/models/recurring_detector.py) · [anomaly_detector.py](ml/models/anomaly_detector.py) · [ml.py](backend/app/api/v1/ml.py) · [test_ml_and_budgets.py](backend/tests/test_ml_and_budgets.py)

---

### 9. AI Financial Copilot

![AI Financial Copilot](docs/screenshots/09-ai-copilot.png)

**What you're seeing:**
The `/copilot` workspace (`AI Financial Copilot`) showing the top grounding bar (`ArthIQ Financial Intelligence · Deterministic Ledger Grounded`, `+ New Chat`), left sidebar (`Conversations` list + `Suggested Prompts` grounded in user state), and an active `Financial Analysis` thread where the user asked *"Where did most of my money go this month?"*. The assistant reply renders clean Markdown (bold headings, bulleted category breakdown with `₹` amounts and percentages, largest entry `₹40,000.00 — collage fees`, cash-flow summary, and 30d vs prior-30d spending shift) without raw `**` tokens.

**What happens here:**
Each message executes a bounded LangGraph `StateGraph` (`ai/graphs/copilot_graph.py`: `guardrail_input` → `plan_tools` → `execute_tools` → `synthesize` → `guardrail_output`). Input guardrails block prompt injection, cross-user probes, SQL execution requests, and secret/payment queries; up to `4` schema-validated read tools (`AUTHORISED_READ_TOOLS` with `extra="forbid"`) execute using the server-verified `trusted_user_id`; responses format cleanly via XSS-safe React tokenization (`SafeMarkdown`); and any write request (such as creating a budget) generates an `AIProposal` in `pending_confirmation` that mutates nothing until explicitly approved via `POST /api/v1/ai/proposals/{id}/approve`.

**Why it matters:**
Unbounded LLM chatbots cannot be trusted with financial calculations or silent database writes. Restricting the model to read-only user-scoped backend tools and requiring explicit human confirmation for proposals keeps answers traceable and accounts safe.

**Engineering evidence:** [apps/web/src/app/copilot/page.tsx](apps/web/src/app/copilot/page.tsx) · [SafeMarkdown.tsx](apps/web/src/components/ui/SafeMarkdown.tsx) · [copilot_graph.py](ai/graphs/copilot_graph.py) · [ai/tools/registry.py](ai/tools/registry.py) · [safety.py](ai/guardrails/safety.py) · [test_ai_copilot_safety.py](ai/tests/test_ai_copilot_safety.py) · [test_ai_copilot.py](backend/tests/test_ai_copilot.py)

---

## AI & ML Engineering Architecture

ArthIQ enforces a strict separation between ledger truth, statistical ML inference, and natural-language synthesis:

### 1. Deterministic Financial Calculations
- Implemented in [financial_engine.py](backend/app/services/financial_engine.py) using `decimal.Decimal` quantized to `NUMERIC(19, 4)` (`ROUND_HALF_UP`).
- Enforces single-currency aggregation checks (`MIXED_CURRENCY_AGGREGATION`), ignores `voided` entries, separates `pending` holds from `posted`/`reconciled` balances, nets `refund` inflows against category and period expenses, and pairs internal transfers under `transfer_group_id` so self-transfers never inflate income or expenses.

### 2. Machine Learning Intelligence Engine
- **Hybrid Transaction Categoriser** ([categorizer.py](ml/models/categorizer.py), [train_categorizer.py](ml/training/train_categorizer.py)): Combines persisted user rule memory (`TransactionCategoryRule`), a Scikit-learn `FeatureUnion` (`word_tfidf` 1–2 n-grams + `char_wb` 3–5 char n-grams) + calibrated `LogisticRegression` artifact (`ml/registry/store.py` & `ModelVersion`), and deterministic Indian-merchant keyword priors (`SWIGGY`, `BLINKIT`, `BESCOM`, `IRCTC`, etc.). Scores below `0.42` abstain instead of forcing low-confidence labels.
- **Merchant Normaliser** ([merchant_resolver.py](ml/models/merchant_resolver.py)): Canonicalizes UPI/POS narrations with fuzzy similarity and explicit collision guards (`_FORBIDDEN_MERGE_GROUPS`: e.g., `amazon` vs `amex`, `airtel` vs `airbnb`, `ola` vs `oyo`).
- **Recurring Commitment Detector** ([recurring_detector.py](ml/models/recurring_detector.py)): Enforces `>= 2` cycles and interval/amount CV tolerances across `weekly`, `biweekly`, `monthly`, `quarterly`, and `annual` schedules.
- **Spending Anomaly Detector** ([anomaly_detector.py](ml/models/anomaly_detector.py)): Combines Median + MAD Z-scores, rare-category novelty, 24h merchant bursts, and `IsolationForest` (`n_estimators=80`, `contamination=0.08`) when `>= 15` expense records exist.
- **Expense Forecaster** ([forecaster.py](ml/models/forecaster.py)): `Ridge(alpha=2.0)` with calendar seasonality features, 7-day holdout `MAE`, and empirical residual `p10`/`p50`/`p90` intervals gated behind `14` span / `5` active-day sufficiency thresholds (`45+` days for full seasonal regression).
- **Budget Overrun Estimator** ([budget_overrun.py](ml/models/budget_overrun.py)): Blends active cycle spend pace (60%) and historical category daily mean (40%) plus upcoming recurring obligations into calibrated risk tiers.

### 3. Bounded LangGraph Copilot & Safety Guardrails
- **Orchestration** ([copilot_graph.py](ai/graphs/copilot_graph.py)): Bounded `StateGraph` (`guardrail_input` → `plan_tools` → `execute_tools` → `synthesize` → `guardrail_output`) capped at `MAX_GRAPH_TOOL_CALLS = 4`.
- **10 Authorised Read Tools** ([ai/tools/registry.py](ai/tools/registry.py)): `get_account_balances`, `get_cashflow_summary`, `search_transactions`, `get_budgets_and_overruns`, `get_savings_goals`, `get_recurring_patterns`, `get_anomalies`, `get_expense_forecast`, `get_spending_insights`, and `search_financial_context` — validating inputs via `_StrictToolInput` (`extra="forbid"`) and deriving identity solely from server-injected `ToolExecutionContext.trusted_user_id`.
- **Tenant-Scoped Retrieval (RAG)** ([knowledge_retriever.py](ai/retrieval/knowledge_retriever.py)): Scores `CURATED_PRODUCT_CONCEPTS` and authenticated user document/transaction excerpts via Scikit-learn `TfidfVectorizer` cosine similarity (strictly tenant-isolated), abstaining below `MIN_RETRIEVAL_SCORE = 0.20`. *(PostgreSQL `init.sql` provisions `pgvector` for future vector-embedding expansion.)*
- **Provider Abstraction**: Runs offline with `DeterministicGroundedProvider` (`LLM_PROVIDER=none`) by default and supports server-side `gemini`, `openai`, `anthropic`, and `ollama` HTTP adapters ([http_adapters.py](ai/providers/http_adapters.py)). AI features respect user privacy consent (`ai_copilot_enabled` via `PATCH /api/v1/users/me`).

---

## Technical Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (Shared Types & Design Tokens)"]
        WEB["Next.js 15 Web App\n(React 19, TypeScript)\nHttpOnly Refresh Proxy"]
        AND["Expo SDK 52 Android App\n(React Native, SecureStore,\nAsyncStorage Offline Queue)"]
    end

    subgraph API["FastAPI Modular Monolith (/api/v1)"]
        AUTH["Auth & Rate Limiter\n(Argon2id, HS256 JWT,\nRotating Refresh Families)"]
        LEDGER["Accounts, Transactions,\nBudgets & Goals Services\n(Decimal NUMERIC(19,4))"]
        INGEST["Ingestion Pipeline\n(CSV, pdfplumber PDF,\nPillow + Tesseract OCR)"]
        MLSVC["ML Intelligence Service\n(Scikit-learn, NumPy, Pandas)"]
        AISVC["LangGraph Copilot Service\n(Guardrails, 10 Read Tools,\nTF-IDF RAG, Proposals)"]
    end

    subgraph Data["Persistence & Storage"]
        PG[("PostgreSQL\nAuthoritative Ledger,\nAudit Logs, ML & AI Tables")]
        FS[("Private File Storage\nSHA-256 Verified Uploads\n(Local FS Implemented / S3 Planned)")]
    end

    subgraph Optional["Configurable / Optional Integrations"]
        LLM["External LLM Providers\n(Gemini / OpenAI / Anthropic / Ollama)\nDefault: Deterministic Offline"]
        REDIS["Redis + Celery\n(Optional Distributed Rate Limit /\nPlanned Worker Dispatch)"]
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

    AISVC -.->|"LLM_PROVIDER != none"| LLM
    API -.->|"RATE_LIMIT_BACKEND=redis"| REDIS
```

---

## Financial Integrity & Security

| Control Area | Verified Implementation | Source Reference |
| :--- | :--- | :--- |
| **Exact Money Arithmetic** | Python `Decimal` (`ROUND_HALF_UP`), string-encoded JSON amounts, `NUMERIC(19, 4)` PostgreSQL columns, and `BigInt` minor-unit sums in UI charts; rejects un-converted cross-currency mixing. | [base.py](backend/app/models/base.py), [financial_engine.py](backend/app/services/financial_engine.py), [moneyHelpers.ts](apps/web/src/lib/moneyHelpers.ts) |
| **Transfer & Refund Semantics** | Paired internal transfers share a `transfer_group_id` and never inflate income/expenses; refunds net directly against gross expense and category totals. | [transaction_service.py](backend/app/services/transaction_service.py), [`compute_cashflow_summary`](backend/app/services/financial_engine.py#L182-L250) |
| **Idempotency & Concurrency** | Transaction creation accepts `Idempotency-Key`; updates support `expected_updated_at` (`409 Conflict` on stale edits); file uploads store `SHA-256` digests and row fingerprints. | [transaction_service.py](backend/app/services/transaction_service.py), [duplicate_detector.py](backend/app/services/duplicate_detector.py) |
| **Import Staging & Reconciliation** | CSV, PDF, and receipt uploads stage in `review_required`, flag duplicates and closing-balance discrepancies, and commit atomically only upon explicit user confirmation. | [ingestion_service.py](backend/app/services/ingestion_service.py) |
| **Authentication & Sessions** | `Argon2id` password hashing (`time_cost=2`, `memory_cost=65536`), `15m` HS256 JWT access tokens, `14d` opaque rotating refresh tokens with family replay revocation, `HttpOnly` cookies on Web, and `expo-secure-store` on Android. | [password.py](backend/app/security/password.py), [tokens.py](backend/app/security/tokens.py), [auth_service.py](backend/app/services/auth_service.py), [route.ts](apps/web/src/app/api/auth/session/route.ts) |
| **User-Level Data Isolation** | Private endpoints derive identity strictly via `Depends(get_current_user)` and scope every repository query by `user_id`; cross-user IDOR and private-document tests run in pytest. | [deps.py](backend/app/api/deps.py), [test_security_audit_regressions.py](backend/tests/test_security_audit_regressions.py) |
| **Auditability & Rate Limits** | Auth, ledger, import, budget, goal, and AI actions append `AuditEvent` records without raw secrets; sliding-window limits guard auth and AI routes (`memory` default or `redis`). | [identity.py](backend/app/models/identity.py), [rate_limit.py](backend/app/core/rate_limit.py) |
| **Safe AI Operations** | Prompt-injection/SQLi/exfiltration filters, schema-locked read tools, untrusted-text sanitization, privacy toggle (`ai_copilot_enabled`), and mandatory human approval before `AIProposal` execution. | [safety.py](ai/guardrails/safety.py), [copilot_graph.py](ai/graphs/copilot_graph.py) |

---

## Technology Stack

| Layer | Technologies & Verified Versions |
| :--- | :--- |
| **Web Frontend** | Next.js `15.1.7`, React `19.0.0`, TypeScript `5.7.3`, `@arthiq/design-tokens` CSS/JS theme tokens, custom SVG charts, `Plus Jakarta Sans` / `Sora` / `JetBrains Mono` |
| **Mobile (Android)** | React Native `0.76.7`, Expo `~52.0.35`, React Navigation `^7.0.0`, `expo-secure-store`, `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`, `expo-document-picker`, `expo-image-picker` |
| **Backend API** | Python `3.12+` (CI `3.12`; verified locally on `3.14`), FastAPI `0.162.0`, Uvicorn `0.54.0`, Pydantic `2.14.2`, SQLAlchemy `2.1.6`, Alembic `1.14.1`, `psycopg[binary]` `3.2.13`, `orjson` `3.11.9` |
| **Database & Cache** | PostgreSQL (`pgvector/pgvector:pg16` in Docker; compatible with PostgreSQL 16–18), Redis `5.2.1` client (`redis:7-alpine`) & Celery `5.4.0` (configured optional) |
| **ML & Agentic AI** | Scikit-learn `1.8.0`, NumPy `2.5.5`, Pandas `2.3.3`, SciPy `1.17.1`, Joblib `1.6.0`, LangGraph `0.6.11`, LangChain Core `0.3.86`, `httpx` `0.28.1` |
| **Ingestion & OCR** | `pdfplumber` `0.11.6`, `pypdf` `5.4.0`, `pytesseract` `0.3.13`, Pillow `12.1.0`, Tesseract OCR binary |
| **Security** | `argon2-cffi` `23.1.0`, `PyJWT` `2.10.1` |
| **Testing & Tooling** | `pytest` `9.2.0`, `pytest-asyncio` `1.3.0`, `ruff` `0.8.4`, `mypy` `1.14.1`, Playwright `^1.66.1`, Jest `~29.7.0`, `@testing-library/react-native` `12.9.0`, GitHub Actions CI |

---

## Monorepo Structure

```text
ArthIQ/
├── .github/workflows/ci.yml       # Ruff, Mypy, env validation, OpenAPI diff, contrast, pytest, TS & Android Jest
├── apps/
│   ├── web/                       # Next.js 15 App Router web app (Overview, Workspace, Transactions, Accounts, Imports, Planning, Budgets, Goals, Intelligence, Copilot, Reports, Settings, Login)
│   └── android/                   # Expo SDK 52 Android app with offline draft queue, sync engine & SecureStore
├── backend/
│   ├── app/
│   │   ├── api/v1/                # FastAPI routers (auth, users, accounts, transactions, imports, budgets, goals, ml, ai, health)
│   │   ├── core/                  # Settings, SQLAlchemy engine, exceptions, logging, rate limiter, reference seed data
│   │   ├── models/                # SQLAlchemy ORM models (identity, accounts, transactions, planning, documents, intelligence, ai, reports)
│   │   ├── repositories/          # User-scoped data-access layer
│   │   ├── schemas/               # Pydantic v2 request/response schemas
│   │   ├── security/              # Argon2id password hashing and JWT/refresh token helpers
│   │   └── services/              # Financial engine, CSV/PDF/OCR ingestion, budgets, goals, ML & AI services
│   ├── migrations/                # Alembic migrations (0001 initial schema, 0002 ingestion & OCR fields)
│   └── tests/                     # Backend, auth, financial engine, ingestion, security & PostgreSQL integration tests
├── ml/                            # Scikit-learn categorizer, merchant resolver, forecaster, anomaly & recurring detectors, model registry
├── ai/                            # LangGraph copilot graph, 10 read tools, guardrails, TF-IDF retrieval, deterministic & external LLM adapters
├── packages/
│   ├── api-client/                # Typed shared HTTP client (@arthiq/api-client)
│   ├── brand-assets/              # Lotus brand marks & SVG/app assets
│   ├── contracts/                 # Exported OpenAPI v1 JSON specification
│   ├── design-tokens/             # Shared color, typography & spacing tokens (@arthiq/design-tokens)
│   └── shared-types/              # Shared TypeScript interfaces (@arthiq/shared-types)
├── infrastructure/                # Dockerfiles, Postgres/pgvector init SQL, Redis config, monitoring & deployment guides
├── scripts/                       # Env validation, OpenAPI export, idempotent DB seeding, WCAG contrast checks
└── docs/                          # Architecture, ADRs, schema/ER docs, security audit, ML/AI specs & screenshots
```

---

## Local Setup & Execution Guide (Windows PowerShell)

### Prerequisites
- **Node.js** `>= 20.11.0` and **npm** `>= 10.0.0` (per root `package.json`)
- **Python** `>= 3.12`
- **PostgreSQL** `16+` on port `5432` (or **Docker Desktop** using `docker-compose.yml`)
- **Tesseract OCR** *(needed for receipt OCR and scanned-PDF OCR fallback; auto-checked at `C:\Program Files\Tesseract-OCR\tesseract.exe` on Windows or configured via `TESSERACT_CMD` in `.env`)*

### 1. Clone the Repository

Working directory: your chosen workspace parent folder

```powershell
git clone <repository-url> ArthIQ
cd ArthIQ
```

### 2. Configure Root `.env`

Working directory: repository root (`ArthIQ`)

```powershell
Copy-Item .env.example .env
```

Update `.env` with non-placeholder local values before running migrations:
- Generate a 32+ character `JWT_SECRET_KEY`:
  ```powershell
  python -c "import secrets; print(secrets.token_urlsafe(48))"
  ```
- Set `POSTGRES_PASSWORD` and `DATABASE_URL` to match your local PostgreSQL credentials (`arthiq_dev` on port `5432` by default).
- Leave `LLM_PROVIDER=none` to use the offline `DeterministicGroundedProvider`, or configure `LLM_PROVIDER` (`gemini`, `openai`, `anthropic`, `ollama`), `LLM_MODEL`, and `LLM_API_KEY`.

### 3. Install Frontend & Shared Workspace Dependencies

Working directory: repository root (`ArthIQ`)

```powershell
npm install --workspaces --include-workspace-root
```

### 4. Create Backend Virtual Environment & Install Requirements

Working directory: `ArthIQ\backend` (returns to root `ArthIQ`)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt -r requirements-dev.txt
cd ..
```

### 5. Start PostgreSQL (Preserving Any Existing Data)

Working directory: repository root (`ArthIQ`)

Option A — Start the Docker Compose PostgreSQL service (`5432`):

```powershell
docker compose up -d postgres
```

Option B — Confirm an existing local Windows PostgreSQL service is running:

```powershell
Get-Service postgresql*
```

Validate environment variables before touching the database:

```powershell
backend\.venv\Scripts\python.exe scripts\validate_env.py
```

### 6. Apply Database Migrations & Seed Reference Data

Working directory: `ArthIQ\backend` (then `ArthIQ`)

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
cd ..
backend\.venv\Scripts\python.exe scripts\seed_dev.py
```

`seed_dev.py` creates missing system `account_types` and `transaction_categories` idempotently without modifying or deleting existing user data.

### 7. Start the FastAPI Backend

Working directory: repository root (`ArthIQ`) — running with `--app-dir backend` from the repository root ensures `.env`, `ml/`, and `ai/` resolve directly:

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

- **Health Check**: `http://127.0.0.1:8000/api/v1/health`
- **Swagger / OpenAPI Docs** (`APP_ENV=development` or `test`): `http://127.0.0.1:8000/docs`

### 8. Start the Next.js Web Frontend

Working directory (in a **second terminal**): repository root (`ArthIQ`)

Development server:

```powershell
npm --workspace @arthiq/web run dev
```

Or production build + start:

```powershell
npm --workspace @arthiq/web run build
npm --workspace @arthiq/web run start
```

- **Web Application URL**: `http://localhost:3000` (sign-in & registration at `http://localhost:3000/login`)

### Optional: Start the Expo Android App

Working directory: `ArthIQ\apps\android` (default emulator API URL in `.env.example`: `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8000/api/v1`):

```powershell
cd apps\android
npx expo start --android
```

---

## Testing & Verification

Commands align with [CI workflow](.github/workflows/ci.yml) and workspace scripts:

```powershell
# 1. Backend, ML & AI Lint, Formatting & Mypy Type Checks (from ArthIQ\backend)
cd backend
.\.venv\Scripts\python.exe -m ruff check app tests ..\ml ..\ai
.\.venv\Scripts\python.exe -m ruff format --check app tests ..\ml ..\ai
$env:MYPYPATH = ".."
.\.venv\Scripts\python.exe -m mypy --config-file pyproject.toml app ..\ml ..\ai

# 2. Backend, ML, AI & Security Pytest Suite (from ArthIQ\backend; set ARTHIQ_TEST_DATABASE_URL for PostgreSQL integration tests)
.\.venv\Scripts\python.exe -m pytest -v
cd ..

# 3. Environment & WCAG Contrast Checks (from ArthIQ)
backend\.venv\Scripts\python.exe scripts\validate_env.py
backend\.venv\Scripts\python.exe scripts\verify_contrast.py

# 4. TypeScript Type Checks Across All 5 Workspaces (from ArthIQ)
npm run typecheck

# 5. Next.js Web Production Build & Playwright E2E Suite (from ArthIQ; E2E requires running PostgreSQL, FastAPI & Next.js)
npm --workspace @arthiq/web run build
npm --workspace @arthiq/web run test:e2e

# 6. Android Jest Unit/Flow Suite & Production JS Bundle Export (from ArthIQ)
npm --workspace @arthiq/android test -- --runInBand
cd apps\android
npx expo export --platform android
cd ..\..
```

*(Note: `apps/web` uses `next build` for build-time type and lint validation without a checked-in `.eslintrc` file, so running `next lint` standalone prompts for interactive configuration.)*

---

## Documentation Index

- **Documentation Hub**: [docs/README.md](docs/README.md)
- **Product & Journeys**: [PRD](docs/product/PRD.md) · [Software Requirements](docs/product/SOFTWARE_REQUIREMENTS.md) · [User Journeys](docs/product/USER_JOURNEYS.md)
- **Architecture & Domain**: [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) · [Architecture Decisions (ADRs)](docs/architecture/ARCHITECTURE_DECISIONS.md) · [Financial Domain](docs/architecture/FINANCIAL_DOMAIN.md) · [Ingestion Pipeline](docs/architecture/INGESTION_PIPELINE.md) · [Roadmap](docs/architecture/ROADMAP.md)
- **API & Schema**: [API Overview](docs/api/API_OVERVIEW.md) · [Database Design Overview](docs/database/DATABASE_DESIGN_OVERVIEW.md) · [Schema & ER Diagrams](docs/database/DATABASE_SCHEMA_AND_ER.md)
- **Design & Accessibility**: [Design System](docs/design/DESIGN_SYSTEM.md) · [Brand Guidelines](docs/design/BRAND_GUIDELINES.md) · [Information Architecture](docs/design/INFORMATION_ARCHITECTURE.md) · [Responsive Design](docs/design/RESPONSIVE_DESIGN.md) · [Visual QA Report](docs/design/VISUAL_QA_REPORT.md)
- **ML, AI & Security**: [ML Architecture](docs/ml/ML_ARCHITECTURE.md) · [AI Agent Architecture](docs/ai/AI_AGENT_ARCHITECTURE.md) · [Security Requirements](docs/security/SECURITY_REQUIREMENTS.md) · [Security Audit Report](docs/security/SECURITY_AUDIT_REPORT.md)
- **Engineering, Deployment & Reports**: [Local Setup & Deployment](docs/deployment/LOCAL_SETUP_AND_DEPLOYMENT.md) · [Testing Strategy](docs/testing/TESTING_STRATEGY.md) · [Final-Year Project Report](docs/project/FINAL_YEAR_PROJECT_REPORT.md) · [Demo Walkthrough](docs/project/DEMO_WALKTHROUGH.md) · [Presentation Outline](docs/project/PRESENTATION_OUTLINE.md)
