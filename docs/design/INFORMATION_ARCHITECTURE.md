# ArthIQ — Information Architecture & Screen Specifications

**Version**: 1.0 (Phase 02 Design Baseline)

---

## 1. Navigation Philosophy: Task-Weighted Hierarchy

Not every section belongs at the same visual weight. Daily financial checks (`Overview`, `Transactions`, `Budgets`, `Copilot`) occupy primary navigation; deeper analytical, import, and administrative flows sit cleanly in secondary tiers so the interface stays calm and scannable.

### 1.1 Major Sections & Hierarchy

| Priority Tier | Section | Primary User Question | Desktop Location | Mobile / Android Location |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1 (Daily)** | **1. Overview** | "What is my verified net position and runway right now?" | Top of Left Rail | Bottom Nav Tab 1 |
| **Tier 1 (Daily)** | **2. Transactions** | "Where did money move, and what needs review?" | Left Rail #2 | Bottom Nav Tab 2 |
| **Tier 1 (Daily)** | **3. Budgets** | "Am I on track within my cycle limits?" | Left Rail #3 | Bottom Nav Tab 3 |
| **Tier 1 (Daily)** | **4. Financial Copilot** | "Can I ask or simulate a financial decision?" | Left Rail #4 (or Cmd+J drawer) | Bottom Nav Tab 4 |
| **Tier 2 (Weekly/Monthly)** | **5. Accounts** | "What are my balances and statement imports?" | Left Rail Group 2 | "More" Sheet / Quick Header |
| **Tier 2** | **6. Goals** | "How close am I to my savings targets?" | Left Rail Group 2 (paired in Planning) | "More" Sheet |
| **Tier 2** | **7. Insights** | "What recurring bills or anomalies appeared?" | Left Rail Group 2 | "More" Sheet |
| **Tier 2** | **8. Forecasts** | "What cash-flow pressure is coming next 30–90 days?" | Left Rail Group 2 | "More" Sheet |
| **Tier 3 (Periodic)** | **9. Reports** | "Can I export verified CSV/PDF summaries?" | Left Rail Footer | "More" Sheet |
| **Tier 3 (Periodic)** | **10. Settings** | "How do I manage profile, security, privacy & data?" | Left Rail Footer | Header Avatar → Settings |

---

## 2. High-Fidelity Screen Specifications (All 7 Workflow Groups)

### Group 1: Public & Authentication
- **Landing & Product Explanation**: Minimal architectural layout introducing the `INGEST → VERIFY → UNDERSTAND → ANALYSE → PREDICT → GUIDE` loop, transparent non-bank positioning, interactive preview without fake claims.
- **Sign Up / Login / Password Recovery**: Split-pane desktop (`480px` form sheet + calm ledger summary panel), single-column mobile; inline validation (`12+` char password meter), clear rate-limit & error banners.
- **Onboarding**: 3-step progressive flow — (1) Profile & Cycle Day (`1–28`), (2) `INR` & Privacy/AI Consent confirmation, (3) First Account + Opening Balance (or explicitly badged Sample Sandbox preview).

### Group 2: Financial Overview (Main Dashboard)
- **Net Cash-Flow Hero Strip**: 4-column metric bar (`Net Worth / Liquid Balance`, `Cycle Inflow`, `Cycle Outflow (Excl. Transfers)`, `Net Surplus & Rate`). Internal transfer volume displayed separately as a neutral muted chip.
- **Primary Visual (`8 cols`)**: *Cash-Flow Trend & 30-Day Forecast* chart answering *"Is my trajectory sustainable through cycle end?"* with solid historical line, dashed forecast median, and shaded `p10–p90` uncertainty band.
- **Secondary Column (`4 cols`)**: *Budget Consumption* bullet bars + *Insight Callout* (e.g., upcoming recurring obligation warning) + *Savings Goals Progress*.
- **Bottom Ledger Strip (`12 cols`)**: *Spending Breakdown* horizontal bars alongside *Recent Verified Transactions* table with quick review badges.

### Group 3: Transactions, Accounts & Ingestion
- **Transactions View**: Persistent `FilterBar` (search, account, type including `transfer`/`refund`, category, status, date range selector) + tabular `DataTable` with right-aligned `MoneyText` and slide-over **Transaction Detail Drawer** (showing provenance, refund link action, category correction with instant feedback hook, and void/adjustment audit trail).
- **Create/Edit Transaction Dialog**: Enforces explicit transaction type (`Expense`, `Income`, `Transfer`, `Refund`) before amount/account fields so transfers never masquerade as expenses.
- **Accounts & Statement Import / Preview / Reconciliation**: Account cards with masked last-4 digits and opening-balance provenance; drag-and-drop statement/receipt upload → async status tracker → **Reconciliation Review Grid** highlighting closing-balance deltas, duplicate row fingerprints, and low-confidence OCR cells before atomic commit.

### Group 4: Planning (Budgets & Goals)
- **Budgets**: Cycle selector, threshold markers (`80%`, `100%`), overrun alert pills, and clean creation modal.
- **Goals**: Target amount, saved amount, required monthly contribution rate vs. current surplus feasibility indicator, and immutable contribution history log.

### Group 5: Intelligence & Simulations
- **Insights (Behaviour, Recurring, Anomalies)**: Recurring obligation calendar & fixed-load ratio; Anomaly Investigation queue explaining exact statistical reason (`3.1× category median` or `Potential duplicate debit within 8 min`) with `Confirm Expected` / `Link Refund` actions.
- **Forecasts & Overrun Prediction**: 30/60/90-day fan chart + category overrun probability gauges + explicit data-sufficiency banner when history `< 30` days.
- **Affordability & Budget What-If Simulators**: Side-by-side baseline vs. simulated scenario panel (e.g., ₹45,000 upfront vs. 6-month EMI) showing minimum projected balance impact and goal delay days—explicitly badged *"Simulation Only — Real Ledger Untouched"*.

### Group 6: AI Financial Copilot
- **Layout**: Conversation history sidebar (`260px` desktop, drawer on mobile) + central thread + pinned suggested questions grounded in user context.
- **Trust UX**: Collapsible **Tool Execution Trace** showing exact deterministic backend tools invoked (`get_cashflow_summary`, `run_purchase_simulation`), inline evidence references, and **Human-Confirmation Proposal Cards** displaying exact before/after diffs with explicit **Approve & Apply** / **Reject** buttons.

### Group 7: Reports & Settings
- **Reports & Export**: Date range, account filter, format (`CSV` / `PDF`), and generated report history table.
- **Settings (Profile, Security, Privacy, Data Management)**: Active device session list with revoke button, audit log viewer, AI/ML consent toggles, full personal data export, and re-authenticated account deletion workflow.
