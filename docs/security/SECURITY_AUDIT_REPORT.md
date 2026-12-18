# ArthIQ — Security, Privacy & Reliability Audit Report

**Scope**: End-to-end security review of Backend (FastAPI / SQLAlchemy / Alembic), Authentication & Session Layer, Financial Ledger, Ingestion & Document Storage, ML Engine, Agentic AI Copilot, Next.js Web Application, Expo Android Application, Configuration & Dependencies.
**Audit Branch**: `feature/security-hardening`

---

## 1. Executive Summary & Controls Verified Sound

Before detailing vulnerabilities addressed in this hardening cycle, the following core controls were inspected and confirmed operational:

- **Authentication & Password Hashing**: Passwords use **Argon2id** (`argon2-cffi`); access tokens are short-lived `HS256` JWTs (`15 min` default); refresh tokens use opaque secrets hashed with HMAC/SHA before storage (`token_hash`), rotated on every `/auth/refresh` with automatic full-family revocation on replay (`REFRESH_TOKEN_REUSED`).
- **Financial Precision & Ledger Invariants**: All amounts use `decimal.Decimal` and PostgreSQL `NUMERIC(19, 4)`; floats are rejected by schema validators; internal transfers use paired debit/credit legs (`transfer_group_id`) excluded from gross income/expense; duplicate/concurrent writes honor `Idempotency-Key` and optimistic `expected_updated_at` concurrency (`409 CONFLICT_STALE_UPDATE`).
- **Authorisation & Tenant Isolation**: Authenticated `user_id` is derived exclusively from verified server-side JWT claims (`get_current_user`). Cross-user IDOR isolation across Accounts, Transactions, Budgets, Imports, Private Documents, ML endpoints, and AI Conversations/Proposals returns `404`.
- **Upload & File Integrity**: `validate_upload_content` checks byte limits, extensions, magic bytes (`.png`, `.jpg`, `%PDF-`), blocks dangerous binary signatures (`MZ`, `\x7fELF`, `#!`, `PK\x03\x04`), rejects encrypted/oversized PDFs, and caps Pillow pixels at `40 MP`.
- **AI Safety**: LangGraph Copilot runs deterministic/read-only backend tools bound to `trusted_user_id`, sanitizes untrusted merchant/document text, applies TF-IDF tenant filtering *before* vectorization, blocks injection/exfiltration/payment probes, honors `UserPreference.ai_copilot_enabled` (`403 AI_COPILOT_DISABLED`), and requires explicit human confirmation (`POST /api/v1/ai/proposals/{id}/approve`) before executing any write.

---

## 2. Prioritized Audit Findings & Remediations

| ID | Severity | Component | Finding & Root Cause | Remediation Applied | Regression Test |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **HIGH** | `backend/app/api/deps.py`, `config.py` | **Per-IP Rate-Limit & Audit IP Spoofing via `X-Forwarded-For`**: `get_client_ip()` unconditionally trusted client-supplied `X-Forwarded-For` headers, allowing attackers to bypass `auth_*`, `imports_upload`, and `ai_*` rate limits by rotating spoofed headers. | Added `Settings.trusted_proxy_ips` (default empty). `get_client_ip()` now honors `X-Forwarded-For` **only** when `request.client.host` matches an explicitly trusted reverse proxy IP. | `test_xff_spoofing_does_not_bypass_rate_limit`, `test_get_client_ip_only_trusts_configured_proxy` |
| **SEC-02** | **HIGH** | `backend/app/main.py`, `middleware/request_context.py` | **Missing Global Unhandled-Exception Redaction & API Security Headers**: No catch-all `Exception` handler guaranteed sanitized 500 JSON responses across deployments, and API responses omitted `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Cache-Control: no-store`. | Added sanitized global `Exception` handler (`500 INTERNAL_ERROR`) in `main.py` and baseline security + `no-store` headers in `RequestContextMiddleware`. | `test_unhandled_exception_does_not_leak_internal_details`, `test_security_headers_and_request_id_sanitization` |
| **SEC-03** | **MEDIUM** | `backend/app/api/v1/imports.py` | **Private Attachment Header Hardening**: `download_private_document` interpolated DB filename directly into `Content-Disposition` and lacked an attachment sandbox CSP. | Applied `sanitize_filename()` at response emission and added `Content-Security-Policy: default-src 'none'; sandbox` alongside `nosniff` and `no-store`. | `test_private_document_download_enforces_sandbox_csp_and_isolation` |
| **SEC-04** | **MEDIUM** | `apps/web/next.config.ts`, `api/auth/session/route.ts` | **Missing Web Security Headers & BFF Error/Cache Hardening**: Next.js omitted baseline security headers and `X-Powered-By` suppression; `/api/auth/session` lacked `Cache-Control: no-store`, production `Secure` cookie fallback, and non-JSON upstream failure guards. | Disabled `poweredByHeader`, added response security headers in `next.config.ts`, enforced `Cache-Control: no-store`, safe JSON parsing, and production `Secure` fallback in `session/route.ts`. | Web `tsc --noEmit` + `next build` + Playwright E2E |
| **SEC-05** | **MEDIUM** | `apps/android/src/state/AuthContext.tsx`, `offlineStore.ts` | **Plaintext Offline Financial Cache Retained on Android Logout**: `logout()` cleared `SecureStore` JWT/refresh tokens but left cached `accounts`, `transactions`, `budgets`, and `summary` in `AsyncStorage`. | Added `purgeOfflineCacheOnLogout(userId, purgeUnsyncedQueue)` called in `logout()` to immediately delete `ledger_cache` while safely preserving unsynced offline transaction drafts unless `revokeAll=true`. | Jest test in `apps/android/__tests__/sync_engine.test.ts` |
| **SEC-06** | **LOW** | `backend/app/middleware/request_context.py`, `config.py` | **Unvalidated `X-Request-ID` Reflection & Wildcard CORS Check**: Arbitrary client `X-Request-ID` strings could propagate to headers/logs; production config did not reject `*` in `cors_origins`. | Enforced `^[A-Za-z0-9._-]{1,64}$` on incoming `X-Request-ID` (replacing invalid values with fresh `uuid4()`) and rejected wildcard `*` CORS origins in `staging`/`production`. | `test_security_headers_and_request_id_sanitization`, `test_production_rejects_wildcard_cors_origins` |

---

## 3. Audit Gaps, External Tooling & Remaining Operational Items

- **Rate Limiter Storage Backend**: Current `SlidingWindowRateLimiter` uses process-local thread-safe memory buckets (`deps.py`). For horizontal multi-worker scaling in deployment hardening (Prompt 10), configure Redis-backed sliding window counters and list load-balancer IPs explicitly in `TRUSTED_PROXY_IPS`.
- **Android Native Device Encryption**: `SecureStore` stores tokens in hardware-backed Keystore on Android, whereas `AsyncStorage` ledger caches are plaintext SQLite entries inside the app's private data directory. `SEC-05` limits exposure after logout; device-level encryption (`SQLCipher` / encrypted storage) can be evaluated during native hardening if offline snapshots contain multi-month archives.
- **External Vulnerability Advisories**: Registry-backed `npm audit` / online CVE feeds cannot be queried inside the air-gapped sandbox; dependency vulnerability scanning should run in GitHub Actions with internet-enabled runners.
- **Live External LLM Providers**: Verified `ExternalHTTPProvider` timeout (`504`) and upstream rate-limit (`429`) handling via mocked `httpx` responses; end-to-end live calls against external providers require valid credentials (`LLM_PROVIDER`, `LLM_API_KEY`) outside CI.
