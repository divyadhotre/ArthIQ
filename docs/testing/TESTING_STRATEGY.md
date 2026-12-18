# ArthIQ — Testing Strategy & Verification Ledger

**Version**: 2.0 (Prompts 01–10 Integrated Release)

---

## 1. Testing Pyramid & Tooling

| Layer | Tools | Scope & Invariants |
| :--- | :--- | :--- |
| **Backend Unit & Domain Tests** | `pytest`, `httpx` (`TestClient`) | Config validation, logging redaction, `Decimal` math invariants, auth Argon2id + JWT rotation, CSV/PDF/Tesseract OCR parsing, normalisation, duplicate detection |
| **Backend PostgreSQL Integration** | `pytest` + PostgreSQL 18 (`arthiq_test`) | SQLAlchemy models, Alembic up/down/re-upgrade (`0001` ↔ `0002`), unique idempotency constraints, user ownership/IDOR isolation, budgets CRUD, private storage |
| **ML Evaluation & Parity Tests** | `pytest` + `scikit-learn` (`ml/tests/`) | Training/inference feature parity, calibrated categorization threshold gating, merchant resolution, anomaly detection, recurring `>= 2` cycle guard, forecast sufficiency gates |
| **AI Copilot Safety & Integration** | `pytest` (`ai/tests/`, `tests/test_ai_copilot.py`) | LangGraph bounds, prompt-injection & cross-tenant rejection, strict `extra="forbid"` tool args, pre-vectorization tenant RAG isolation, `AI_COPILOT_DISABLED` consent check, human-confirmed budget proposal workflow, mocked HTTP timeout/429 error recovery |
| **Security Regression Suite** | `pytest` (`tests/test_security_audit_regressions.py`) | `X-Forwarded-For` proxy spoofing resistance, Redis rate-limiter enforcement & local fallback, wildcard CORS blocking, attachment sandbox CSP, sanitized unhandled 500s, `X-Request-ID` validation |
| **Frontend & Android Checks** | `tsc --noEmit`, `jest`, `expo export`, `next build` | Workspace TypeScript checks (5 packages), Android RN Testing Library flows + offline sync/purge tests, Expo Android JS export (`--no-bytecode`), WCAG AA contrast (`verify_contrast.py`) |
| **Playwright Web E2E** | `@playwright/test` (`tests/e2e/full_journey.spec.ts`) | Real Chromium flow against Next.js + FastAPI + PostgreSQL 18: register -> accounts -> income/expense/transfer -> CSV import/edit/commit -> search -> live ML Insights -> live Budgets -> AI Copilot draft & approval -> responsive `375x812` overflow check -> settings -> logout |

---

## 2. Reproducible Verification Commands

1. **Environment, OpenAPI & Accessibility Checks**:
   ```bash
   backend\.venv\Scripts\python.exe scripts/validate_env.py
   backend\.venv\Scripts\python.exe scripts/verify_contrast.py
   backend\.venv\Scripts\python.exe scripts/export_openapi.py
   ```
2. **Python Lint, Typecheck & Full PostgreSQL Pytest Suite**:
   ```bash
   cd backend
   .\.venv\Scripts\python.exe -m ruff format --check app tests ../ml ../ai
   .\.venv\Scripts\python.exe -m ruff check app tests ../ml ../ai
   .\.venv\Scripts\python.exe -m mypy app ../ml ../ai
   $env:ARTHIQ_TEST_DATABASE_URL="postgresql+psycopg://arthiq:arthiq_dev_pass@127.0.0.1:55432/arthiq_test"
   .\.venv\Scripts\python.exe -m pytest -v
   ```
3. **Node Workspace Typechecks, Android Jest, Expo Export, Web Build & E2E**:
   ```bash
   npm run typecheck
   npm run test --workspace @arthiq/android -- --runInBand
   cd apps/android; npx expo export --platform android --no-bytecode; cd ../..
   npm run build --workspace @arthiq/web
   npm run test:e2e --workspace @arthiq/web
   ```

---

## 3. Non-Negotiable Quality Gates

1. Tests **must not** be skipped or assertions weakened to produce a green status.
2. Financial calculation changes require regression tests proving zero float drift and transfer neutrality.
3. No AI write action may bypass explicit human confirmation.
4. Blocked checks (e.g. native JDK 25 Android Gradle incompatibility, offline external LLM API keys) must be reported explicitly as `BLOCKED` or `NOT VERIFIED`.
