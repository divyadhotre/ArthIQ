# ArthIQ — End-to-End User Journeys

**Version**: 1.0 (Phase 01 Baseline)
Every journey specifies happy path, failure modes, cancellation, and retry behavior across Web and Android.

---

## Journey 1: Registration and Authentication
- **Actor**: New or returning user.
- **Happy Path**:
  1. User submits email + strong password (`>= 12` chars) on Web or Android.
  2. Backend validates input, hashes password with Argon2id, creates user + default settings (`INR`, `Asia/Kolkata`), emits `user.registered` audit event, issues access token (15m) + refresh token (14d).
  3. Client stores tokens securely (HttpOnly cookie or secure memory/Keychain/EncryptedSharedPreferences) and routes to Onboarding (first login) or Home Dashboard.
- **Failure**: Weak password → inline validation error (`422`); duplicate email → generic non-enumerating/safe error (`409` or safe guidance); rate limit exceeded → `429 Retry-After`.
- **Cancellation**: User navigates back before submitting; no partial user row created.
- **Retry**: On expired access token (`401`), client transparently invokes `/api/v1/auth/refresh` once; if refresh fails or is revoked, client clears session and prompts re-login.

## Journey 2: First-Time Onboarding
- **Actor**: Newly registered user.
- **Happy Path**:
  1. User selects primary financial profile (`Student`, `Salaried`, `Individual`) and monthly cycle start day (e.g., 1st for students, 1st/last working day/5th for salaried).
  2. User confirms `INR` currency and opts into/reviews AI/ML processing preferences.
  3. User is guided to create their first account (or explicitly explore clearly labeled Sample Demo Data mode—never mixed with real ledger).
- **Failure / Cancellation**: Closing mid-onboarding saves draft step or defaults safely; user can complete onboarding anytime before creating accounts.
- **Retry**: Idempotent onboarding completion endpoint (`PUT /api/v1/users/me/onboarding`).

## Journey 3: Creating Financial Accounts
- **Actor**: Authenticated user.
- **Happy Path**: User selects account type (`savings_bank`, `salary_account`, `cash_wallet`, `credit_card`), enters display name (e.g., "HDFC Salary"), optional last-4 digits, and `INR` currency.
- **Failure**: Duplicate account label or invalid currency code → `422` validation message.
- **Cancellation**: Form reset; nothing written.

## Journey 4: Entering Opening Balances
- **Actor**: User setting up an account.
- **Happy Path**: User enters exact opening balance (e.g., `24500.00`) and effective date. Backend creates an immutable opening-balance ledger entry (`type=adjustment`, `source=opening_balance`) inside a DB transaction.
- **Failure**: Negative opening balance on a standard savings account (unless credit card/liability) → validation prompt explaining sign convention.
- **Retry**: Corrections after posting create an explicit adjustment entry with audit reason rather than silently rewriting history.

## Journey 5: Manually Creating Transactions
- **Actor**: User logging cash/UPI/card activity.
- **Happy Path**: User picks transaction type (`expense`, `income`, `transfer`, `refund`), amount (`Decimal` validated), account (and destination account if `transfer`), category, date/time, and optional note. Backend validates ownership of all referenced accounts, persists atomically, and updates deterministic read views.
- **Failure**: Same source and destination account on transfer → `422`; network timeout → client retains form draft and sends idempotency key on retry so double-tap never double-posts.
- **Cancellation**: Discard draft modal if unsaved changes exist.

## Journey 6: Importing Bank Statements (CSV / PDF)
- **Actor**: User uploading monthly bank statement (e.g., HDFC/SBI/ICICI).
- **Happy Path**:
  1. User selects account and uploads CSV or PDF (`<= 10 MB`).
  2. Backend validates magic bytes, computes SHA-256 hash, stores file privately, creates `import_job` (`status=queued`), and enqueues async worker.
  3. Worker parses rows, checks per-row fingerprint against existing ledger, runs ML category suggestions, checks statement closing balance reconciliation, and marks job `review_required`.
  4. User reviews staged rows (duplicates highlighted, low-confidence rows flagged), approves/edits, and clicks **Confirm Import** to commit atomically.
- **Failure**: Corrupted/encrypted PDF or unsupported format → `import_job` transitions to `failed` with actionable message (e.g., password-protected PDF guidance—never store PDF passwords permanently); unreconciled closing balance → warning banner blocking silent commit until acknowledged/resolved.
- **Cancellation**: User cancels staged import → staged rows discarded; private file retained or deleted per retention policy without touching ledger.
- **Retry**: Re-uploading same file detects identical SHA-256 hash and offers resuming previous job instead of duplicating transactions.

## Journey 7: Uploading Receipts
- **Actor**: User snapping a photo or uploading PDF receipt on Android/Web.
- **Happy Path**: Upload validated → private storage → Celery/OCR worker (PyMuPDF + Tesseract) extracts merchant, date, line items/total, tax → staged as `review_required` → user confirms or links to an existing UPI debit transaction.
- **Failure**: Blurry image / OCR empty → user notified with manual entry side-by-side preview of the receipt.
- **Retry**: Re-run OCR or attach manually.

## Journey 8: Reviewing Extracted Information
- **Actor**: User inspecting staged statement rows or OCR receipt.
- **Happy Path**: Split view (document preview/summary + editable structured table). Low-confidence fields highlighted with amber indicator; duplicates marked `skip` by default. User edits category, fixes date/amount, marks internal transfers, and commits.
- **Failure**: Validation error on any row highlights the exact row without losing edits to other rows.

## Journey 9: Correcting Categories
- **Actor**: User fixing an auto-categorized or misclassified transaction.
- **Happy Path**: User selects new category (and optionally "Remember for merchant X"). Backend updates transaction, writes `category_feedback` record + audit event, and updates budget/analytics totals immediately.
- **Cancellation / Undo**: Toast/action allows reverting to previous category within session or via audit history.

## Journey 10: Creating Budgets
- **Actor**: User setting monthly/cycle spending limits.
- **Happy Path**: User picks category (or overall discretionary cap), enters limit in `INR`, sets alert thresholds (e.g., 75%, 90%, 100%), and saves. Immediate deterministic calculation shows current cycle spend vs. limit.
- **Failure**: Overlapping duplicate active budget for same category & cycle → `409` with option to edit existing budget.

## Journey 11: Setting Savings Goals
- **Actor**: User planning a target (e.g., "Emergency Fund ₹1,50,000" or "College Tablet ₹18,000").
- **Happy Path**: User enters target amount, target date, optional linked savings account, and monthly contribution plan. System computes required monthly/weekly savings rate and feasibility against current net surplus.
- **Failure**: Target date in the past or zero target amount → inline validation error.

## Journey 12: Viewing Analytics
- **Actor**: User exploring financial behavior.
- **Happy Path**: User selects time range (`Current Cycle`, `Last 3 Months`, `Custom`). Dashboard renders net cash flow (transfers excluded), category breakdown, top merchants, burn rate, and day-of-month spend curve. Empty state prompts adding first transaction or exploring clearly badged Sample Mode.
- **Failure**: Backend error → non-blocking retry banner with preserved filter state.

## Journey 13: Understanding Recurring Expenses
- **Actor**: User reviewing fixed commitments.
- **Happy Path**: Recurring detector lists detected subscriptions, rent, EMIs, and SIPs with cadence, average amount, next expected date, and total monthly fixed load. User can confirm, pause tracking, or dismiss false positives.

## Journey 14: Investigating Unusual Transactions
- **Actor**: User notified of an anomaly (e.g., 3.2× higher merchant debit or potential duplicate charge within 10 minutes).
- **Happy Path**: User opens anomaly card → inspects explanation ("₹4,850 at Merchant Y vs historical ₹900–₹1,200") → marks as **Expected**, **Duplicate/Refund Pending**, or **Link Refund**.

## Journey 15: Reviewing Forecasts
- **Actor**: User checking next 30/60/90 days cash-flow outlook.
- **Happy Path**: UI displays projected balance trajectory (`p50` median + `p10–p90` uncertainty band), upcoming recurring outflows, and pressure dates (e.g., projected dip below ₹5,000 on 24th). If transaction history `< 30 days`, UI clearly explains low-history deterministic baseline instead of hiding uncertainty.

## Journey 16: Asking the Financial Copilot Questions
- **Actor**: User asking e.g. "How much did I spend on food delivery in the last 30 days compared to my budget?"
- **Happy Path**:
  1. Request enters LangGraph orchestrator with server-verified `user_id`.
  2. Copilot invokes deterministic analytics & budget tools (`get_category_spend`, `get_budget_status`), receives exact `Decimal` figures + transaction count.
  3. Copilot returns concise answer citing exact figures, date range, and tool provenance.
- **Failure**: LLM timeout or disabled → fallback message offering direct deterministic dashboard links; never guesses numbers.

## Journey 17: Simulating an Expensive Purchase
- **Actor**: User considering e.g. a ₹45,000 laptop (upfront vs. 6-month no-cost EMI).
- **Happy Path**:
  1. User opens Simulation Lab (or asks Copilot to open a simulation).
  2. User enters amount, payment structure (upfront or EMI tenure/rate), and start date.
  3. Backend clones read-only cash-flow snapshot, projects impact on 90-day minimum balance and active savings goal dates, and displays side-by-side comparison.
  4. Real ledger remains **100% untouched**.
- **Cancellation**: Closing simulation discards ephemeral run unless user explicitly saves simulation scenario.

## Journey 18: Creating AI-Generated Budget or Savings Proposals
- **Actor**: User asking Copilot "Help me free up ₹4,000/month to hit my tablet goal faster."
- **Happy Path**:
  1. Copilot analyzes historical discretionary categories via read-only tools and generates a structured `Proposal` (e.g., reduce Dining Out cap from ₹6,500 to ₹4,000, increase Tablet Goal contribution by ₹2,500).
  2. UI displays a **Confirmation Card** with exact before/after diffs.
  3. User clicks **Approve & Apply** → backend executes validated write inside DB transaction and logs audit event.
- **Cancellation / Rejection**: User clicks **Reject** or edits values; proposal marked `rejected`, zero ledger/budget changes made.

## Journey 19: Exporting Financial Reports
- **Actor**: User needing records for personal review or tax prep.
- **Happy Path**: User picks date range, accounts, and format (`CSV` or `PDF`) → async or fast stream builds user-scoped report → download link served through authenticated endpoint with audit log `report.exported`.
- **Failure**: Empty range → informative message before generating empty file.

## Journey 20: Managing Privacy and Account Settings
- **Actor**: User controlling security and data lifecycle.
- **Happy Path**: User reviews active refresh sessions, revokes old Android/Web devices, toggles ML personalization/AI copilot consent, downloads full data archive, or initiates account deletion (with password re-authentication and cooling-off confirmation).
