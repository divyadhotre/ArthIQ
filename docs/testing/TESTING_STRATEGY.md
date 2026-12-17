# ArthIQ — Testing Strategy

**Version**: 1.0 (Phase 01 Baseline)

---

## 1. Testing Pyramid & Tooling

| Layer | Tools | Scope & Invariants |
| :--- | :--- | :--- |
| **Backend Unit & Domain Tests** | `pytest`, `httpx` (`TestClient`) | Config validation, logging redaction, `Decimal` math invariants, auth crypto, business services |
| **Backend Integration Tests** | `pytest` + PostgreSQL test DB | SQLAlchemy models, Alembic up/down migrations, unique idempotency constraints, user isolation |
| **ML Evaluation & Parity Tests** | `pytest` + `scikit-learn` metrics | Feature parity between training and inference, reproducible offline evaluation gates |
| **AI Guardrail & Eval Tests** | `pytest` (`ai/tests/`) | No `user_id` parameter injection, confirmation gate enforcement, deterministic tool grounding |
| **Frontend Component & Type Tests** | `tsc --noEmit`, Jest / Vitest / Testing Library | Shared TypeScript types, decimal money formatting, loading/empty/error states |
| **End-to-End Tests** | Playwright (Web), Expo/Detox or Maestro (Android) | Critical user journeys from registration to copilot proposals |

---

## 2. Directory Conventions

- `backend/tests/`: Mirrors `backend/app/` (`test_config.py`, `test_health.py`, later `unit/`, `integration/`).
- `ai/tests/`: AI agent graph, guardrail, and tool isolation tests.
- `apps/web/tests/`: Web unit and Playwright E2E tests.
- `apps/android/__tests__/`: Android component and client tests.

---

## 3. Non-Negotiable Quality Gates

1. Tests **must not** be skipped or assertions weakened just to achieve a green CI run.
2. Any financial calculation change requires regression tests verifying zero float drift and transfer neutrality.
3. Any new endpoint requires at least one authorization/isolation test once authentication lands in Phase 02.
