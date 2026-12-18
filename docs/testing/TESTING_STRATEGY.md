# ArthIQ — Testing Strategy

**Version**: 1.2 (Prompts 01–05 Implemented Verification)

---

## 1. Testing Pyramid & Tooling

| Layer | Tools | Scope & Invariants |
| :--- | :--- | :--- |
| **Backend Unit & Domain Tests** | `pytest`, `httpx` (`TestClient`) | Config validation, logging redaction, `Decimal` math invariants, auth Argon2id + JWT rotation, CSV/PDF/Tesseract OCR parsing, normalisation, duplicate detection |
| **Backend Integration Tests** | `pytest` + PostgreSQL 18 (`arthiq_test`) | SQLAlchemy models, Alembic up/down/re-upgrade (`0001` ↔ `0002`), unique idempotency constraints, user ownership/IDOR isolation, private storage authorization |
| **ML Evaluation & Parity Tests** | `pytest` + `scikit-learn` metrics (Deferred Phase) | Feature parity between training and inference, reproducible offline evaluation gates |
| **AI Guardrail & Eval Tests** | `pytest` (`ai/tests/`) (Deferred Phase) | No `user_id` parameter injection, confirmation gate enforcement, deterministic tool grounding |
| **Frontend Type & Build Checks** | `tsc --noEmit`, `next build` | Shared TypeScript types (`@arthiq/shared-types`, `@arthiq/api-client`, `@arthiq/design-tokens`, `@arthiq/web`), WCAG AA contrast (`verify_contrast.py`) |
| **End-to-End Integration Tests** | Playwright (`apps/web/tests/e2e/full_journey.spec.ts`) | Real Chrome browser against Next.js + FastAPI + PostgreSQL 18 covering registration, accounts, income/expense/transfer, CSV import/edit/commit, ledger balance math, search, mobile viewport (`375x812`), settings, and logout |

---

## 2. Verified Test Suites & Commands

1. **Environment & Accessibility Verification**:
   ```bash
   backend\.venv\Scripts\python.exe scripts/validate_env.py
   backend\.venv\Scripts\python.exe scripts/verify_contrast.py
   ```
2. **Backend Static Analysis & 42-Test Pytest Suite (against PostgreSQL)**:
   ```bash
   cd backend
   .\.venv\Scripts\python.exe -m ruff format --check app tests
   .\.venv\Scripts\python.exe -m ruff check app tests
   .\.venv\Scripts\python.exe -m mypy app
   $env:ARTHIQ_TEST_DATABASE_URL="postgresql+psycopg://arthiq:arthiq_dev_pass@127.0.0.1:55432/arthiq_test"
   .\.venv\Scripts\python.exe -m pytest -v
   ```
   Test modules currently verified (`42 passed`):
   - `test_config.py` (6), `test_health.py` (5), `test_money_and_logging.py` (5), `test_financial_engine.py` (6)
   - `test_auth_and_users.py` (7), `test_accounts_and_transactions.py` (5), `test_postgres_integration.py` (3)
   - `test_ingestion_and_ocr.py` (5)
3. **Frontend TypeScript, Build & Playwright E2E**:
   ```bash
   npm run typecheck --workspace @arthiq/shared-types --workspace @arthiq/api-client --workspace @arthiq/design-tokens --workspace @arthiq/web
   npm run build --workspace @arthiq/web
   npm run test:e2e --workspace @arthiq/web
   ```

---

## 3. Non-Negotiable Quality Gates

1. Tests **must not** be skipped or assertions weakened just to achieve a green CI run.
2. Any financial calculation change requires regression tests verifying zero float drift and transfer neutrality.
3. Any new endpoint requires at least one authorization/isolation test once authentication lands in Phase 02.
