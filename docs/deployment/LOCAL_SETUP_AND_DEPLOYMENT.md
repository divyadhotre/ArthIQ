# ArthIQ — Local Setup and Deployment Guide

**Version**: 1.0 (Phase 01 Baseline)

---

## 1. Prerequisites

- **Git** (`>= 2.40`)
- **Python** (`>= 3.12`, tested locally on Python `3.14.4`)
- **Node.js** (`>= 20.11`, tested locally on Node `v24.15.0` with `npm 11.12.1`)
- **Docker Desktop / Docker Engine + Docker Compose v2** (required to run PostgreSQL 16 + `pgvector`, Redis 7, and containerized services)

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

### Step 3: Node.js Workspace Setup (Web, Android, Shared Packages)
From the repository root:
```bash
npm install
npm run typecheck
```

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
python scripts/export_openapi.py
```
This writes the canonical schema to `packages/contracts/openapi/openapi.v1.json`, which CI checks for drift.

---

## 4. Database Migration Workflow (Phase 02+)
```bash
cd backend
alembic upgrade head
# Create a new migration:
alembic revision --autogenerate -m "describe_change"
```
