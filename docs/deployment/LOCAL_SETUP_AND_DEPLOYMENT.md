# ArthIQ — Local Setup and Deployment Guide

**Version**: 1.2 (Prompts 01–05 Integrated Release)

---

## 1. Prerequisites

- **Git** (`>= 2.40`)
- **Python** (`>= 3.12`, verified on Python `3.14.4`)
- **Node.js** (`>= 20.11`, verified on Node `v24.15.0` with `npm 11.12.1`)
- **PostgreSQL** (`>= 16`, verified on PostgreSQL `18.3` via local service/cluster or Docker)
- **Tesseract OCR** (`>= 5.x`, verified on `v5.4.0.20240606`; configurable via `TESSERACT_CMD` on Windows or system `tesseract` on Linux/Docker)
- **Docker Desktop / Docker Engine + Docker Compose v2** (optional containerized runtime for PostgreSQL 16 + `pgvector`, Redis 7, backend with `tesseract-ocr`, and web)

---

## 2. Local Development Setup

### Step 1: Clone and Configure Environment
```bash
cp .env.example .env
```
Edit `.env` to replace placeholder `JWT_SECRET_KEY` and `POSTGRES_PASSWORD` values for local development.

Validate configuration:
```bash
python scripts/validate_env.py
```

### Step 2: Backend Python Environment
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt -r requirements-dev.txt
pytest
```

Run the FastAPI server locally:
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
OpenAPI docs (in development mode): `http://localhost:8000/docs`
Health check: `http://localhost:8000/api/v1/health`

### Step 3: Node.js Workspace Setup (Web & Shared Packages)
From the repository root (note: scope workspace installs to web + shared packages when developing web without Android native toolchain):
```bash
npm install --workspace @arthiq/shared-types --workspace @arthiq/api-client --workspace @arthiq/design-tokens --workspace @arthiq/web --include-workspace-root
npm run typecheck --workspace @arthiq/shared-types --workspace @arthiq/api-client --workspace @arthiq/design-tokens --workspace @arthiq/web
npm run build --workspace @arthiq/web
npm run start --workspace @arthiq/web
```
Web application runs at `http://127.0.0.1:3000` (with `/api/auth/session` proxying refresh cookies cleanly to `API_INTERNAL_BASE_URL`).

> **Windows Note**: Run `mypy`, `ruff`, `pytest`, and `alembic` via `backend\.venv\Scripts\python.exe -m <module>` when Windows Application Control blocks direct script `.exe` wrappers inside virtual environments.

### Step 4: Docker Infrastructure (PostgreSQL + pgvector, Redis, Backend, Web)
From the repository root (requires Docker running):
```bash
docker compose up --build -d
docker compose ps
```
Stop services:
```bash
docker compose down
```

---

## 3. Exporting and Verifying OpenAPI Contracts
Whenever backend schemas or routes change:
```bash
backend\.venv\Scripts\python.exe scripts/export_openapi.py
```
This writes the canonical schema to `packages/contracts/openapi/openapi.v1.json`, which CI checks for drift.

---

## 4. Database Migration & Seed Workflow
```bash
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
# Seed default account types and categories:
cd ..
backend\.venv\Scripts\python.exe scripts/seed_dev.py
# Create a new migration:
cd backend
.\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe_change"
```
