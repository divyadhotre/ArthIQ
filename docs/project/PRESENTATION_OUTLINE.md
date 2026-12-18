# ArthIQ — Final-Year Project Presentation Outline (14 Slides)

1. **Title & Product Identity**: ArthIQ (*Understand Money. Master Decisions.*) — India-first AI Personal Financial Intelligence Platform.
2. **Problem Statement**: Float rounding bugs, transfer double-counting, noisy Indian UPI statements, hallucinating finance chatbots, and unreliable offline mobile sync.
3. **Objectives & Product Differentiators**: Expense tracker vs budgeting app vs financial analytics vs **Personal Financial Intelligence** (`INGEST → VERIFY → UNDERSTAND → ANALYSE → PREDICT → GUIDE → LEARN`).
4. **Target Personas & Scope**: Students, salaried professionals, individuals; INR primary currency; strict non-bank boundary (no credential scraping or payment execution).
5. **System Architecture**: Modular monolith (FastAPI, PostgreSQL 16/18, Next.js 15, Expo React Native, Scikit-learn, LangGraph, optional Redis) + shared OpenAPI 3.1 contracts.
6. **Financial Correctness & PostgreSQL Ledger**: `Decimal` & `NUMERIC(19, 4)`, ISO 4217, two-leg transfer neutrality, refund netting, immutable audit history, idempotency, `409` optimistic concurrency.
7. **Evidence-First Ingestion & OCR Pipeline**: CSV/PDF/PNG/JPEG validation, Tesseract OCR fallback, duplicate detection, reconciliation discrepancy checks, staged review gate.
8. **Machine Learning Intelligence Engine**: Synthetic Indian categorization benchmark, merchant normalization, `>= 2` cycle recurring detection, neutral MAD/burst anomalies, `p10/p50/p90` forecasts with insufficient-history guard, budget-overrun risk.
9. **Agentic AI Financial Copilot (LangGraph)**: Bounded `StateGraph` (`<= 4` tool calls), provider-independent interface (`deterministic` + external HTTP adapters), 9 authorised read tools, tenant-isolated TF-IDF RAG.
10. **Human-in-the-Loop AI Safety**: Guardrails against injection/exfiltration/cross-tenant escalation + mandatory `AIProposal` confirmation before any ledger write.
11. **Web & Offline-First Android UX**: Adaptive Precision Ledger design system (WCAG AA contrast), BFF `HttpOnly` refresh cookies on Web, `SecureStore` + `AsyncStorage` idempotent queue & logout cache purge on Android.
12. **Security Audit & Hardening Summary**: Trusted proxy `X-Forwarded-For` validation, global error redaction, attachment sandbox CSP, response security headers, Redis fallback limiter.
13. **Verification & Test Results**: Live PostgreSQL `pytest` (backend + ML + AI + security regressions), `mypy`, `ruff`, workspace `tsc`, Android Jest, Expo export, Next.js build, Playwright E2E.
14. **Limitations, Release Readiness & Future Roadmap**: Native JDK 17 APK build note, external LLM testing boundary, deferred Goals/Simulations/Reports, future Account Aggregator roadmap.
