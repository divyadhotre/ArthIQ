# ArthIQ — Architecture Decision Records (ADRs)

**Version**: 1.0 (Phase 01 Baseline)

---

## ADR-001: Modular Monolith vs. Microservices
- **Status**: Accepted
- **Context**: ArthIQ requires strict financial consistency (atomic transactions across accounts, ledger entries, refunds, budgets, and imports) while serving Web and Android clients with a lean engineering footprint.
- **Decision**: Build a **FastAPI modular monolith** with clean internal domain boundaries (`api/`, `services/`, `repositories/`, `models/`, `schemas/`, `security/`) and separate worker processes (Celery) only for CPU/IO-heavy async jobs (OCR, PDF parsing, ML training/batch scoring).
- **Consequences**: Avoids distributed transaction complexity, network serialization overhead, and operational sprawl. Domain boundaries remain clean so a heavy module (e.g., OCR/ML) can later be extracted if scale warrants.

## ADR-002: PostgreSQL as the Financial Source of Truth
- **Status**: Accepted
- **Context**: Personal financial records require ACID guarantees, foreign-key integrity, unique constraints for idempotent imports, and exact numeric types.
- **Decision**: Use **PostgreSQL 16** as the sole authoritative financial database, accessed via SQLAlchemy 2.x and versioned via Alembic migrations.
- **Consequences**: Strong transactional safety, deterministic aggregations, and native support for `NUMERIC(19,4)`, JSONB audit metadata, and `pgvector`.

## ADR-003: Exact Decimal Financial Arithmetic (`NUMERIC(19,4)`)
- **Status**: Accepted
- **Context**: IEEE-754 binary floats (`float`, JS `number` for non-integer decimals) introduce representation drift (e.g., `0.1 + 0.2 != 0.3`), which is unacceptable in financial ledgers.
- **Decision**:
  - PostgreSQL columns store monetary amounts as `NUMERIC(19,4)` alongside ISO 4217 `CHAR(3)` currency codes (`INR` default).
  - Python backend uses `decimal.Decimal` strictly; Pydantic validates decimal inputs and forbids float coercion where precision loss could occur.
  - JSON API payloads serialize monetary values as decimal strings (e.g., `"1499.5000"`).
  - TypeScript clients treat money as branded decimal strings (`MoneyAmount`) and format/calculate using integer paise (`bigint`/minor units) or decimal helpers—never native float arithmetic.
- **Consequences**: Zero floating-point rounding bugs; slightly stricter serialization rules across API boundaries.

## ADR-004: Shared `/api/v1` Contract for Web and Android
- **Status**: Accepted
- **Context**: Both Next.js Web and React Native Expo Android clients must stay synchronized in data shapes, validation errors, and financial logic.
- **Decision**: Expose a single versioned `/api/v1` OpenAPI contract from FastAPI, export it to `packages/contracts/openapi/openapi.v1.json`, and share typed DTOs and HTTP client logic via `packages/shared-types` and `packages/api-client`.
- **Consequences**: Eliminates duplicated business logic and API drift between Web and Android; CI validates OpenAPI contract consistency.

## ADR-005: ML Inference Architecture (Embedded Adapter + Versioned Registry)
- **Status**: Accepted
- **Context**: ML models (transaction categorizer, recurring detector, anomaly detector, cash-flow forecaster) need deterministic versioning, low-latency inference, and graceful fallbacks.
- **Decision**: House ML training/evaluation/inference code in `ml/` with a versioned file-backed model registry (`ml/registry/`) storing serialized artifacts + metadata (`model_version`, `training_data_manifest`, `metrics`, `feature_schema_hash`). FastAPI loads approved lightweight models through an inference adapter, while batch retraining/scoring runs via Celery.
- **Consequences**: No extra model-serving infrastructure needed initially; strict rule that core ledger works even if ML models are absent or low-confidence.

## ADR-006: LangGraph for Agentic AI Orchestration
- **Status**: Accepted
- **Context**: The financial copilot requires multi-step tool calling, deterministic numeric grounding, state persistence, and mandatory human confirmation interrupts before write proposals.
- **Decision**: Use **LangGraph** in `ai/graphs/` to orchestrate explicit state graphs (`input_guard -> intent_router -> deterministic_tools / simulation / rag -> proposal_gate / synthesis -> output_guard`).
- **Consequences**: Inspectable, testable agent execution paths with built-in checkpoint/approval semantics instead of opaque single-prompt loops.

## ADR-007: RAG via PostgreSQL `pgvector`
- **Status**: Accepted
- **Context**: Users may ask semantic questions over uploaded receipt text, financial notes, or Indian personal-finance educational guides without introducing a separate vector database cluster.
- **Decision**: Use **`pgvector` inside PostgreSQL** (`pgvector/pgvector:pg16`) for embeddings when RAG is introduced in Phase 09, enforcing `WHERE user_id = :trusted_user_id` (or public educational scope) on every vector query. RAG supplies context only—never numeric balances or totals.
- **Consequences**: Single operational database backup/security boundary; strict tenant isolation at SQL level.

## ADR-008: Private Document Storage Strategy
- **Status**: Accepted
- **Context**: Uploaded bank statements and receipts contain highly sensitive PII and financial history and must never be publicly accessible via static URLs.
- **Decision**: Store uploaded files in a private non-web-served storage root (`STORAGE_BACKEND=local` in dev, S3/compatible private bucket in production) keyed by UUID + SHA-256 checksum, served only through authenticated, ownership-verified backend endpoints after MIME/magic-byte validation.
- **Consequences**: Prevents unauthorized URL guessing and public bucket exposure.

## ADR-009: Background Task Processing (Redis + Celery)
- **Status**: Accepted
- **Context**: PDF statement parsing, Tesseract OCR, batch ML retraining, and PDF report generation can exceed HTTP request timeouts.
- **Decision**: Use **Redis** as broker/result backend and **Celery** for asynchronous jobs starting in Phase 05, keeping all job state persisted in PostgreSQL (`import_jobs`, `report_jobs`) so status survives worker restarts.
- **Consequences**: Responsive API endpoints and retryable ingestion pipelines.

## ADR-010: Authentication and Token Strategy
- **Status**: Accepted
- **Context**: Both browser (Next.js) and mobile (Expo Android) clients need secure session management with short blast radius on token leakage.
- **Decision**:
  - Hash passwords with **Argon2id**.
  - Issue short-lived **JWT access tokens (15 minutes)** carrying `sub` (user UUID), `jti`, `iat`, `exp`.
  - Issue **rotating opaque refresh tokens (14 days)** stored as cryptographic hashes in PostgreSQL with `family_id` for replay detection and per-device revocation.
  - Web client uses secure cookie/BFF or memory + HttpOnly refresh cookie pattern (finalized in Phase 02); Android uses `expo-secure-store`.
- **Consequences**: Strong protection against credential stuffing and refresh token theft across both platforms.

## ADR-011: Monorepo Root Alignment & npm Workspaces
- **Status**: Accepted
- **Context**: The prompt template illustrates `arthiq-fintech-platform/` as the conceptual root, while the initialized Git repository sits at `ArthIQ/`. Additionally, `Node 24` and `npm 11` are preinstalled on the development host while `pnpm` is not.
- **Decision**: Place the monorepo directly at `ArthIQ/` (matching the Git root) and use native `npm` workspaces (`apps/*`, `packages/*`) with `package-lock.json` for zero-extra-bootstrap-dependency JS tooling.
- **Consequences**: Clean Git history, seamless CI/local parity, and immediate workspace resolution.
