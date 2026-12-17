# ArthIQ — Product Requirements Document (PRD)

**Version**: 1.0 (Phase 01 Baseline)
**Status**: Approved for Architecture Review
**Target Geography**: India (`INR` initial default currency, `Asia/Kolkata` timezone default)
**Target Platforms**: Web (Next.js) and Android (React Native / Expo)

---

## 1. Product Vision

ArthIQ transforms fragmented personal financial records (bank statements, UPI receipts, manual entries, recurring bills, and savings goals) into **verified financial understanding, short- and medium-term cash-flow forecasts, and explainable everyday decision support**.

ArthIQ is **not** a bank, payment processor, lender, or regulated investment adviser. It is an intelligent personal financial workspace owned by the user, grounded in a deterministic double-entry-aware personal ledger and augmented by transparent ML models and a guardrail-enforced financial copilot.

### Core Product Loop

```text
INGEST → VERIFY → UNDERSTAND → ANALYSE → PREDICT → GUIDE → LEARN FROM FEEDBACK
```

1. **INGEST**: Capture transactions via manual entry, CSV/PDF bank statement imports, and receipt image/PDF uploads.
2. **VERIFY**: Deduplicate imports idempotently, validate totals/reconciliation, distinguish transfers/refunds from expenses, and confirm extracted fields with the user.
3. **UNDERSTAND**: Classify transactions, detect recurring obligations (rent, SIPs, EMIs, subscriptions, mess fees), and group spending by life context.
4. **ANALYSE**: Present deterministic cash-flow summaries, category trends, burn rate, savings rate, and goal progress.
5. **PREDICT**: Forecast upcoming obligations, end-of-month surplus/deficit pressure, and goal completion timelines with explicit confidence intervals.
6. **GUIDE**: Answer natural-language financial questions via backend-verified tools, simulate big purchases safely without mutating the ledger, and propose actionable budget/savings adjustments requiring user approval.
7. **LEARN FROM FEEDBACK**: Record user category corrections, recurring overrides, and rejected/accepted proposals to improve personalization and future model training.

---

## 2. Category Comparison: Why ArthIQ Exists

| Capability Dimension | Expense Tracker | Budgeting App | Financial Analytics App | Personal Financial Intelligence Platform (ArthIQ) |
| :--- | :--- | :--- | :--- | :--- |
| Primary Question Answered | "What did I spend?" | "Am I within my monthly limits?" | "What are my historical trends?" | "What is my true financial position, what pressure is coming, and what happens if I make decision X?" |
| Data Integrity | Manual or basic CSV; often conflates transfers/refunds with spending | Category envelopes; weak reconciliation | Read-only charts over raw entries | Idempotent statement reconciliation, explicit transaction types (`income`, `expense`, `transfer`, `refund`, `reversal`, `adjustment`), provenance & audit trail |
| Intelligence Layer | None or simple keyword rules | Static threshold alerts | Historical ratios & charts | ML categorization + anomaly/recurring detection + cash-flow forecasting with uncertainty + counterfactual simulations |
| Decision Support | None | "You overspent Dining" | Retrospective insights | Explainable copilot backed strictly by deterministic ledger tools + non-mutating purchase simulation + human-confirmed budget/goal proposals |
| User Feedback Loop | Static rules | Manual budget tweaks | None | Explicit correction capture feeding deterministic rules & versioned ML retraining |

**Why ArthIQ combines these capabilities**:
Tracking without budgeting lacks actionability; budgeting without clean reconciliation breaks trust when internal UPI transfers or refunds distort totals; analytics without forward forecasting leaves users reacting too late to cash-flow crunches; and AI advice without a verified ledger hallucinates numbers. Combining verified ingestion, deterministic analytics, calibrated forecasting, and tool-grounded AI in one loop delivers trustworthy everyday intelligence.

---

## 3. Problem Statement

Indian students, salaried professionals, and independent individuals face three compounding problems:

1. **Fragmented Financial Reality**: Money moves across multiple savings accounts, UPI handles, cash wallets, credit cards, and split expenses. Moving ₹5,000 between one's own bank accounts or receiving a ₹1,200 refund frequently inflates "income" or "expense" totals in naive apps.
2. **Retrospective Blindness**: Knowing last month's food spend does not warn a user that annual hostel fees, insurance premiums, and credit card bills collide next week.
3. **Opaque or Unsafe AI Advice**: Generic chatbots cannot access verified personal balances safely, frequently hallucinate arithmetic using floating-point guesses, and cannot safely simulate "What happens to my emergency fund if I buy a ₹45,000 laptop on EMI or upfront?"

---

## 4. Target Users and Personas

### Persona 1: Aarav — College Student (B.Tech / Postgraduate)
- **Profile**: Age 20, lives in hostel/PG in Pune; receives monthly ₹15,000 family allowance + occasional freelance/internship stipends.
- **Accounts**: 1 SBI savings account (UPI), 1 Paytm/cash wallet.
- **Pain Points**: Runs out of money around the 22nd of each month; small UPI transactions (chai, snacks, auto) blur together; forgets semester exam/mess lump sums; wants to save ₹18,000 over 6 months for a tablet.
- **Needs**: Fast mobile/web entry, allowance-cycle budgeting, cash-flow runway indicator ("safe daily spend"), and non-judgmental what-if checks.

### Persona 2: Priya — Early-Career Salaried Professional
- **Profile**: Age 26, software engineer in Bengaluru; ₹95,000/month net salary; pays ₹22,000 rent, ₹8,000 education loan EMI, ₹15,000 mutual fund SIP, supports parents intermittently.
- **Accounts**: Salary account (HDFC), secondary spending account (ICICI), 1 credit card, emergency fund account.
- **Pain Points**: Self-transfers between HDFC and ICICI look like expenses in simple trackers; wants to import monthly PDF/CSV statements without duplicates; wants clarity on true discretionary surplus and whether an upcoming ₹65,000 trip delays her emergency-fund goal.
- **Needs**: Accurate statement import & deduplication, transfer-excluded net cash flow, recurring commitment calendar, purchase/trip simulator, and structured exports.

### Persona 3: Rohan — Individual Consolidating Household & Personal Finances
- **Profile**: Age 34, consultant/salaried hybrid in Mumbai; multiple bank accounts, irregular reimbursements, medical/utility bills, and family savings targets.
- **Pain Points**: Reimbursements and refunds distort monthly burn rate; hard to audit where receipts went; needs confidence in privacy and clear auditability.
- **Needs**: Receipt OCR review workflow, refund linking to original expenses, anomaly flags for duplicate charges/unusual debits, and private data export/deletion controls.

---

## 5. User Pain Points Summary

- Internal transfers between own accounts corrupt expense/income reports.
- Refunds and reversals are rarely linked back to original purchases.
- Bank statement CSV/PDF formats vary across Indian banks (HDFC, ICICI, SBI, Axis, Kotak) and re-uploading overlaps creates duplicate entries.
- Users lack forward visibility into fixed commitments vs. discretionary runway.
- Unexplained "AI insights" feel untrustworthy when users cannot inspect the underlying transactions and math.

---

## 6. Core Value Proposition & Differentiators

### Core Value Proposition
**"Verified personal financial clarity and forward-looking decision support—built on exact arithmetic, explicit user control, and explainable intelligence."**

### Product Differentiators
1. **Ledger-Grade Financial Correctness**: Exact `Decimal` / `NUMERIC(19,4)` accounting, explicit transaction types, transfer neutrality, and refund linkage.
2. **Idempotent, Reconciled Ingestion**: Content-hashed imports, row-level provenance, and mandatory user verification before finalizing ambiguous extracted statement or receipt data.
3. **Explainable ML & Safe Simulation**: Confidence-scored predictions and isolated ledger simulations that never mutate real balances.
4. **Tool-Grounded Copilot with Human-in-the-Loop Writes**: Every numeric claim cites deterministic backend tool outputs; every proposed budget/goal mutation requires explicit confirmation.
5. **Web + Android Parity**: Single FastAPI `/api/v1` contract powering both Next.js Web and Expo Android clients.

---

## 7. Functional Requirements (Summary — Detailed in `SOFTWARE_REQUIREMENTS.md`)

- **FR-01 Identity & Security**: Registration, login, Argon2id password hashing, JWT access + rotating refresh tokens, session revocation, audit log.
- **FR-02 Onboarding & Accounts**: User profile (`INR` default, persona/cycle preference), multi-account creation (bank, cash, card, savings), explicit opening balance ledger entries.
- **FR-03 Core Ledger**: Manual CRUD for transactions with explicit types (`income`, `expense`, `transfer`, `refund`, `reversal`, `adjustment`), statuses (`pending`, `posted`, `voided`, `reconciled`), categories, tags, and refund-to-original linking.
- **FR-04 Statement & Receipt Ingestion**: Private file upload (CSV, PDF statements, JPG/PNG/PDF receipts), async extraction/OCR, staging review queue, idempotent commit, provenance tracking.
- **FR-05 Budgets & Savings Goals**: Period-based budgets (calendar month or custom allowance/salary cycle), threshold alerts, savings goals with target amount/date and contribution tracking.
- **FR-06 Analytics & Reporting**: Transfer-neutral income/expense/net-savings summaries, category breakdown, recurring bill detection, CSV/PDF report exports.
- **FR-07 ML Intelligence**: Transaction auto-categorization with confidence & feedback loop, recurring expense detection, anomaly/unusual transaction detection, cash-flow forecasting with uncertainty bands.
- **FR-08 Decision Simulation**: Non-mutating counterfactual scenarios (one-time purchase, EMI commitment, income change, goal reprioritization).
- **FR-09 Agentic Financial Copilot**: LangGraph conversational assistant backed by read-only deterministic tools, contextual RAG over user financial docs/policies, and confirmation-gated write proposals.
- **FR-10 Privacy & Settings**: Consent preferences, data export (JSON/CSV), document deletion, account deletion workflow.

---

## 8. Non-Functional Requirements

- **Correctness**: Zero floating-point representation of money anywhere in backend, ML monetary aggregations, or client calculations.
- **Security & Privacy**: Strict server-side user isolation (`user_id` derived from verified JWT only), private document storage, PII/financial redaction in logs, rate limiting on auth/sensitive endpoints.
- **Reliability**: Idempotent imports; atomic DB transactions for all ledger writes; graceful degradation if ML/LLM services are unavailable (core ledger and deterministic analytics must still work).
- **Performance**: Standard CRUD and analytics p95 < 300 ms under local/staging load; heavy OCR/PDF/ML batch jobs executed asynchronously with status polling.
- **Accessibility & UX**: Keyboard navigation, WCAG AA contrast, clear loading/empty/error/validation states, explicit labeling of any demo/sample data.
- **Maintainability**: Modular monolith, OpenAPI-driven typed contracts shared across Web and Android, reproducible migrations and CI checks.

---

## 9. Release Scope vs. Out-of-Scope

### In-Scope (Initial 10-Phase Release)
- Web (Next.js) + Android (Expo) clients sharing one FastAPI backend.
- `INR` default currency (architecture stores ISO 4217 code for future extensibility).
- Manual entry, CSV/PDF bank statement ingestion, receipt OCR ingestion with review UI.
- Budgets, savings goals, analytics, recurring detection, anomaly detection, cash-flow forecasting.
- Non-mutating simulations and tool-grounded LangGraph copilot with human confirmation for writes.
- Privacy controls, audit logs, and report exports.

### Explicitly Out-of-Scope (Initial Release)
- **Live bank credential scraping / storing bank passwords** (prohibited).
- **Executing real payments, UPI transfers, or bill payments**.
- **Regulated investment advisory, stock/mutual-fund order execution, or tax filing submission**.
- **Multi-user shared household ledgers / split-group settlements** (designed cleanly for future extension, not Phase 1-10 scope unless explicitly added).
- **Automated Account Aggregator (AA) live production integration** (future consent-based architecture designed cleanly, mock/sandbox-ready interfaces only without live AA FIP onboarding).

---

## 10. Feature Dependencies (High-Level)

1. **Foundation (Phase 01)** → Auth & User Isolation (Phase 02) → Accounts & Core Ledger (Phase 03)
2. Core Ledger → Budgets, Goals & Deterministic Analytics (Phase 04)
3. Core Ledger + Private Storage + Async Jobs → Statement & Receipt Ingestion (Phase 05)
4. Core Ledger + Verified History → ML Categorization, Recurring & Anomaly Detection (Phase 06) + Forecasting (Phase 07)
5. Deterministic Analytics + Forecasts → What-If Simulation Engine (Phase 08)
6. All Deterministic Tools + RAG + Guardrails → Agentic Financial Copilot (Phase 09)
7. Full Integration → Hardening, Exports, Privacy Controls, E2E Verification & Deployment Readiness (Phase 10)

---

## 11. Product Risks and Mitigations

| Risk | Severity | Mitigation |
| :--- | :--- | :--- |
| Duplicate or unreconciled bank statement imports corrupting balances | High | File + row idempotency keys, staging preview, reconciliation check against statement closing balance where available, explicit user approval |
| LLM hallucinating balances or mutating ledger unasked | Critical | LLM has no direct DB access; all numbers come from deterministic backend tools; writes produce `pending_confirmation` proposals only |
| OCR / Indian bank PDF parsing inaccuracies | High | Multi-parser strategy (structured CSV first, text PDF extraction, Tesseract fallback), mandatory user review screen for low-confidence fields |
| Float rounding drift in financial totals | High | Strict `Decimal` + PostgreSQL `NUMERIC(19,4)` enforced by schema, tests, and code review rules |
| Insufficient user transaction history for ML forecasting | Medium | Cold-start fallbacks using deterministic recurring schedules + explicit "insufficient history / low confidence" UI indicators |

---

## 12. Phase 01 Product Discovery Acceptance Criteria

- All target personas, core loop, category comparisons, functional/non-functional boundaries, and out-of-scope guardrails are documented.
- Every product capability maps traceably to requirements (`SOFTWARE_REQUIREMENTS.md`), APIs (`API_OVERVIEW.md`), data tables (`DATABASE_DESIGN_OVERVIEW.md`), and phases (`ROADMAP.md`).
