# ArthIQ — Personal Financial Intelligence Platform

ArthIQ is an AI-powered personal financial intelligence platform built for India-first personal finance workflows (`INR` default currency, UPI/bank statement ingestion, savings goals, forecasting, and explainable decision support).

> **Project Status**: Phase 01 — Product Discovery, System Architecture, and Engineering Foundation.
> Feature endpoints (authentication, ledger, imports, ML, AI copilot) are intentionally not implemented yet; only the foundational repository, configuration validation, health endpoints, contracts, and documentation exist in this phase.

## Core Product Cycle

```
INGEST → VERIFY → UNDERSTAND → ANALYSE → PREDICT → GUIDE → LEARN FROM FEEDBACK
```

## Monorepo Structure

```text
ArthIQ/
├── apps/
│   ├── web/                # Next.js (React + TypeScript) web client
│   └── android/            # React Native (Expo + TypeScript) Android client
├── backend/                # FastAPI modular monolith, SQLAlchemy, Alembic, Pytest
├── ml/                     # Datasets, features, training, evaluation, inference, registry
├── ai/                     # LangGraph agents, deterministic financial tools, RAG, guardrails
├── packages/               # Shared API client, OpenAPI contracts, TypeScript types, design tokens
├── infrastructure/         # Dockerfiles, Postgres/pgvector init, Redis, monitoring, deployment
├── docs/                   # Product, architecture, API, database, security, ML, AI, testing docs
├── scripts/                # Env validation, OpenAPI export, bootstrap scripts
└── .github/workflows/      # GitHub Actions CI pipeline
```

> **Note on Repository Root**: Prompt 01 uses `arthiq-fintech-platform/` as the conceptual root name. Because this Git repository was initialized at `ArthIQ/`, the monorepo sits directly at the repository root so `.git`, CI workflows, and project folders align cleanly.

## Key Architectural Principles

1. **Modular Monolith First**: FastAPI backend with clear domain boundaries (`api/`, `services/`, `repositories/`, `models/`, `schemas/`, `security/`).
2. **Financial Correctness**: No binary floating-point arithmetic for money. All monetary amounts use `Decimal` in Python, string-encoded decimal representations in JSON APIs, and `NUMERIC(19, 4)` + ISO 4217 currency codes in PostgreSQL.
3. **LLM Is Never the Source of Truth**: Numeric answers come strictly from deterministic, user-scoped backend tools; AI write proposals require explicit human confirmation.
4. **Strict User Isolation**: Authenticated identity is derived solely from server-side JWT verification, never from client or LLM parameters.

## Documentation Index

- [Documentation Hub](docs/README.md)
- Product: [PRD](docs/product/PRD.md) · [Software Requirements](docs/product/SOFTWARE_REQUIREMENTS.md) · [User Journeys](docs/product/USER_JOURNEYS.md)
- Architecture: [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) · [Architecture Decisions (ADRs)](docs/architecture/ARCHITECTURE_DECISIONS.md) · [Implementation Roadmap](docs/architecture/ROADMAP.md)
- Contracts & Data: [API Overview](docs/api/API_OVERVIEW.md) · [Database Design Overview](docs/database/DATABASE_DESIGN_OVERVIEW.md)
- Security, ML & AI: [Security Requirements](docs/security/SECURITY_REQUIREMENTS.md) · [ML Architecture](docs/ml/ML_ARCHITECTURE.md) · [AI Agent Architecture](docs/ai/AI_AGENT_ARCHITECTURE.md)
- Engineering: [Testing Strategy](docs/testing/TESTING_STRATEGY.md) · [Local Setup & Deployment](docs/deployment/LOCAL_SETUP_AND_DEPLOYMENT.md)

## Quick Start (Phase 01 Foundation)

1. Copy `.env.example` to `.env` and adjust local secrets if needed.
2. Validate environment configuration:
   ```bash
   python scripts/validate_env.py
   ```
3. Run backend foundation tests:
   ```bash
   cd backend
   pytest
   ```
4. Start local infrastructure with Docker Compose (requires Docker Desktop / Docker Engine):
   ```bash
   docker compose up --build
   ```

See [Local Setup & Deployment](docs/deployment/LOCAL_SETUP_AND_DEPLOYMENT.md) for full instructions.
