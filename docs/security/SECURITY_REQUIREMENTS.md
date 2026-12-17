# ArthIQ — Security and Privacy Requirements

**Version**: 1.0 (Phase 01 Baseline)

---

## 1. Threat Model & Trust Boundaries

1. **Untrusted Inputs**: Web browser requests, Android app requests, uploaded CSV/PDF/image files, natural-language user prompts, and raw LLM tool-call arguments.
2. **Trusted Boundary**: FastAPI security dependency layer (`get_current_user`) verifying JWT signature/expiry and deriving `user_id` strictly from server-side state.
3. **Critical Assets**: User credentials, refresh tokens, ledger entries, bank statements, receipt images, PII, and audit logs.

---

## 2. Authentication & Session Security

- **Password Storage**: Argon2id (`time_cost >= 2`, `memory_cost >= 65536 KiB`, `parallelism >= 1`) via `argon2-cffi`. Minimum length 12 characters.
- **JWT Access Tokens**: Short-lived (`15 min` default). Signed with `JWT_SECRET_KEY` (validated `>= 32` bytes outside dev). Algorithm pinned (`HS256` initially or `RS256`/`EdDSA` keypair).
- **Refresh Token Rotation**: Opaque CSPRNG tokens (`>= 256` bits entropy), persisted only as SHA-256/HMAC hashes in `refresh_tokens`. Reusing a previously rotated token revokes the entire token family immediately and logs a `security.refresh_replay_detected` audit event.
- **Rate Limiting**: Redis-backed sliding-window limits on `/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/refresh`, `/api/v1/imports/*`, and `/api/v1/ai/*`.

---

## 3. Data Isolation & Authorization

- **Mandatory Tenant Scoping**: Every repository query on user-owned tables (`accounts`, `transactions`, `budgets`, `goals`, `import_jobs`, `documents`, `simulations`, `ai_conversations`, `audit_logs`) **must** include `user_id == current_user.id`.
- **Anti-IDOR**: Referencing another user's UUID (e.g., `original_transaction_id` on a refund or `account_id` on a transfer) returns `404` or `403` without leaking existence.
- **AI/LLM Identity Isolation**: `user_id` is **never** accepted as an LLM-supplied tool parameter; LangGraph injects `current_user.id` into the runtime tool context outside model control.

---

## 4. File Upload & Document Privacy

- **Validation**: Enforce max size (`10 MB` default), allow-listed extensions (`.csv`, `.pdf`, `.png`, `.jpg`, `.jpeg`), MIME inspection, and magic-byte verification (reject executable disguised files).
- **Sanitization**: Strip path traversal characters; assign server-generated UUID filenames.
- **PDF & OCR Hardening**: Limit PDF page count and decompression expansion to prevent zip/PDF bombs; never execute embedded PDF JavaScript; process OCR in isolated worker tasks.
- **Private Storage**: Documents stored outside any static/public directory (`LOCAL_STORAGE_ROOT` in dev, private object store in prod). Downloaded only via authenticated endpoints checking file ownership.

---

## 5. Logging, Auditability & Data Lifecycle

- **Structured Redaction**: Logging formatter scrubs `password`, `token`, `refresh_token`, `access_token`, `authorization`, `cookie`, `llm_api_key`, `secret`, and raw statement payloads.
- **Immutable Audit Trail**: `audit_logs` records actor `user_id`, `action`, `resource_type`, `resource_id`, `ip_address` (hashed/masked or operational retention), `user_agent`, `request_id`, and `created_at` for:
  - Registration, login success/failure, logout, session revocation, password change
  - Account creation/archival, import confirmation/rejection, bulk edits
  - AI proposal approval/rejection
  - Data export and account deletion requests
- **No Bank Passwords / No Payments**: ArthIQ explicitly prohibits collecting internet banking passwords, PINs, OTPs, or executing financial transfers. Future Indian Account Aggregator (AA) integration will strictly use consent-artifact workflows.
- **Privacy Controls**: Users can export all personal records and request full cascade deletion (including private documents and vector embeddings).
