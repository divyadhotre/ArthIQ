# ArthIQ — API Overview and Contract Governance

**Version**: 1.0 (Phase 01 Baseline)
**Base Prefix**: `/api/v1`
**Contract Source**: FastAPI OpenAPI 3.1 exported to `packages/contracts/openapi/openapi.v1.json`

---

## 1. Cross-Cutting API Conventions

### 1.1 Monetary & Temporal Formats
- **Money**: All amounts in JSON requests and responses are **base-10 decimal strings** (e.g. `"12500.0000"` or `"450.50"`), validated into `decimal.Decimal` (`> 0` where required, max 4 decimal places). Binary floats are rejected for monetary precision contracts.
- **Currency**: ISO 4217 3-letter uppercase code (`"INR"` default).
- **Timestamps**: ISO 8601 UTC (`"2026-12-17T15:00:00Z"`); display timezone (`Asia/Kolkata` default) applied in presentation or explicit query parameters.

### 1.2 Standard Error Envelope
Every non-2xx API error returns a deterministic JSON payload:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable summary",
    "details": [],
    "request_id": "req_01J..."
  }
}
```

### 1.3 Idempotency & Pagination
- Write endpoints for transactions and import commits support `Idempotency-Key` headers.
- List endpoints support cursor or limit/offset pagination (`limit`, `offset`, `total`).

---

## 2. Implemented Endpoints (Phase 01–03)

| Group | Method | Path | Purpose | Status |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET` | `/api/v1/health` | Process liveness & metadata | Implemented (Phase 01) |
| Health | `GET` | `/api/v1/health/ready` | Dependency readiness report | Implemented (Phase 01) |
| Auth | `POST` | `/api/v1/auth/register` | Register user (Argon2id), issue JWT + refresh token | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/login` | Authenticate, issue JWT + rotating refresh family | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/refresh` | Rotate refresh token (with replay-detection family revocation) | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/logout` | Revoke current family or all user sessions | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/forgot-password` | Queue reset token without email enumeration (`202`) | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/reset-password` | Verify hashed reset token, update password, revoke sessions | Implemented (Phase 03) |
| Auth | `POST` | `/api/v1/auth/verify-email` | Verify user email address using time-limited token | Implemented (Phase 03) |
| Users | `GET` | `/api/v1/users/me` | Fetch authenticated user profile & preferences | Implemented (Phase 03) |
| Users | `PATCH` | `/api/v1/users/me` | Update profile, timezone, cycle day, theme & AI consent | Implemented (Phase 03) |
| Accounts | `GET` | `/api/v1/accounts` | List user accounts with derived ledger/available/reconciled balances | Implemented (Phase 03) |
| Accounts | `POST` | `/api/v1/accounts` | Create account + immutable opening-balance ledger entry (`201`) | Implemented (Phase 03) |
| Accounts | `GET` | `/api/v1/accounts/{id}` | Get single user-owned account & balance breakdown | Implemented (Phase 03) |
| Accounts | `PATCH` | `/api/v1/accounts/{id}` | Update account metadata | Implemented (Phase 03) |
| Accounts | `DELETE` | `/api/v1/accounts/{id}` | Safely archive account (`is_archived = true`) | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions` | Paginated, filtered, sorted user transactions | Implemented (Phase 03) |
| Transactions | `POST` | `/api/v1/transactions` | Atomic create (supports `Idempotency-Key`, 2-leg transfers, refunds, reversals) | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions/summary` | Transfer-neutral Decimal cash-flow summary | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions/search` | Search transactions by merchant, description, or notes | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions/categories` | List system and user-defined transaction categories | Implemented (Phase 03) |
| Transactions | `POST` | `/api/v1/transactions/categories` | Create custom user transaction category | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions/{id}` | Get single user-owned transaction | Implemented (Phase 03) |
| Transactions | `PATCH` | `/api/v1/transactions/{id}` | Update metadata/category with `transaction_history` & feedback | Implemented (Phase 03) |
| Transactions | `DELETE` | `/api/v1/transactions/{id}` | Void transaction (and paired transfer leg) preserving audit history | Implemented (Phase 03) |
| Transactions | `GET` | `/api/v1/transactions/{id}/history` | Immutable edit/void audit history for transaction | Implemented (Phase 03) |
| Imports | `POST` | `/api/v1/imports/csv` | Upload & stage CSV statement for review | Implemented (Phase 04) |
| Imports | `POST` | `/api/v1/imports/pdf` | Upload & parse PDF statement (with OCR fallback) | Implemented (Phase 04) |
| Imports | `POST` | `/api/v1/imports/receipt` | Upload receipt image for Tesseract OCR extraction | Implemented (Phase 04) |
| Imports | `GET` | `/api/v1/imports` | List user import history | Implemented (Phase 04) |
| Imports | `GET` | `/api/v1/imports/{id}` | Get staged import preview, rows & extracted fields | Implemented (Phase 04) |
| Imports | `PATCH` | `/api/v1/imports/{id}/rows/{row_id}` | Correct or exclude staged row before commit | Implemented (Phase 04) |
| Imports | `POST` | `/api/v1/imports/{id}/confirm` | Confirm & atomically commit rows via ledger service | Implemented (Phase 04) |
| Imports | `POST` | `/api/v1/imports/{id}/cancel` | Cancel staged import without mutating ledger | Implemented (Phase 04) |
| Imports | `GET` | `/api/v1/imports/documents/{doc_id}` | Download owner-only private uploaded document | Implemented (Phase 04) |
| Budgets | `GET` | `/api/v1/budgets` | List active/inactive budgets with active-cycle Decimal spend | Implemented (Phase 06) |
| Budgets | `POST` | `/api/v1/budgets` | Create user-scoped category or overall budget | Implemented (Phase 06) |
| Budgets | `GET` | `/api/v1/budgets/{id}` | Get single budget with utilization and threshold state | Implemented (Phase 06) |
| Budgets | `PATCH` | `/api/v1/budgets/{id}` | Update budget limit, threshold, or mapped categories | Implemented (Phase 06) |
| Budgets | `DELETE` | `/api/v1/budgets/{id}` | Safely archive budget (`is_active = false`) | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/status` | Active registered model version, metrics & inference latency telemetry | Implemented (Phase 06) |
| ML | `POST` | `/api/v1/ml/categorize` | Batch category prediction with confidence, unknown gating & user rules | Implemented (Phase 06) |
| ML | `POST` | `/api/v1/ml/feedback/category` | Record correction feedback & persist user categorization rule | Implemented (Phase 06) |
| ML | `POST` | `/api/v1/ml/merchants/resolve` | Resolve raw UPI/bank narration safely without brand collisions | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/anomalies` | Detect unusual spending spikes, category novelty & 24h bursts | Implemented (Phase 06) |
| ML | `POST` | `/api/v1/ml/anomalies/{id}/resolve` | Dismiss or confirm detected unusual activity + record feedback | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/recurring` | Detect `>= 2` cycle recurring commitments with cadence confidence | Implemented (Phase 06) |
| ML | `POST` | `/api/v1/ml/recurring/{id}/confirm` | Confirm or dismiss recurring commitment pattern | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/forecast` | Horizon expense forecast (`p10`/`p50`/`p90`) with sufficiency guard | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/budget-overrun` | Budget overrun probability & separated actual vs predicted spend | Implemented (Phase 06) |
| ML | `GET` | `/api/v1/ml/insights` | 30d category shifts, commitment share, and grounded observations | Implemented (Phase 06) |
| AI Copilot | `GET` | `/api/v1/ai/conversations` | List authenticated user's Copilot conversation threads | Implemented (Phase 08) |
| AI Copilot | `POST` | `/api/v1/ai/conversations` | Create a new Copilot conversation (checks `ai_copilot_enabled`) | Implemented (Phase 08) |
| AI Copilot | `GET` | `/api/v1/ai/conversations/{id}` | Retrieve conversation messages, tool activity, evidence & proposals | Implemented (Phase 08) |
| AI Copilot | `DELETE` | `/api/v1/ai/conversations/{id}` | Delete user-owned conversation thread | Implemented (Phase 08) |
| AI Copilot | `POST` | `/api/v1/ai/conversations/{id}/messages` | Run bounded LangGraph Copilot turn (`25/60s` rate limit) | Implemented (Phase 08) |
| AI Copilot | `GET` | `/api/v1/ai/proposals` | List confirmation-gated AI action proposals | Implemented (Phase 08) |
| AI Copilot | `POST` | `/api/v1/ai/proposals/{id}/approve` | Explicitly confirm and execute proposed action (`15/60s`) | Implemented (Phase 08) |
| AI Copilot | `POST` | `/api/v1/ai/proposals/{id}/reject` | Reject proposed action cleanly without ledger mutation | Implemented (Phase 08) |

---

## 3. Remaining Planned Route Groups (Future Phases)

| Route Group | Prefix | Planned Endpoints (Summary) | Target Phase |
| :--- | :--- | :--- | :--- |
| **Goals** | `/api/v1/goals` | `GET /`, `POST /`, `PATCH /{id}`, `POST /{id}/contributions`, `DELETE /{id}` | Planning Phase |
| **Simulations** | `/api/v1/simulations` | `POST /run`, `GET /`, `GET /{id}`, `DELETE /{id}` | Simulation Phase |
| **Reports** | `/api/v1/reports` | `POST /export`, `GET /jobs/{id}`, `GET /jobs/{id}/download` | Hardening Phase |
| **Privacy & Settings** | `/api/v1/privacy` | `GET /settings`, `PATCH /settings`, `GET /sessions`, `DELETE /sessions/{id}`, `GET /audit-logs`, `POST /data-export`, `POST /account-deletion` | Hardening Phase |
