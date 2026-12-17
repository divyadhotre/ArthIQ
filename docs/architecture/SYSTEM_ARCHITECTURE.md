# ArthIQ — System Architecture

**Version**: 1.0 (Phase 01 Baseline)
**Architectural Style**: Modular Monolith (FastAPI) + Multi-Client Monorepo (Next.js Web, React Native Expo Android) + Shared Contracts

---

## 1. Architectural Overview

ArthIQ is structured as a **modular monolith** backed by **PostgreSQL** (financial source of truth + optional `pgvector` semantic index) and **Redis** (short-lived cache, rate-limiting counters, and Celery task broker). Both the **Next.js web app** and the **Expo Android app** consume the exact same versioned `/api/v1` REST/OpenAPI contract via shared TypeScript client/type packages.

---

## 2. Architecture Diagrams

### 2.1 Overall System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        Web["Next.js Web Client (React + TS)"]
        Android["Android Client (React Native + Expo + TS)"]
    end

    subgraph Shared["Shared Packages"]
        Contracts["OpenAPI v1 Contract & Shared TS Types"]
        ApiClient["Shared Typed API Client"]
    end

    Web --> ApiClient
    Android --> ApiClient
    ApiClient -.->|"Validated against"| Contracts

    subgraph Edge["API & Edge Layer"]
        FastAPI["FastAPI Modular Monolith (/api/v1)"]
        RateLimit["Rate Limiter & Request-ID Middleware"]
    end

    ApiClient -->|"HTTPS JSON (JWT Bearer)"| RateLimit --> FastAPI

    subgraph Async["Background & Heavy Processing"]
        Celery["Celery Worker Pool"]
        DocPipe["Document & OCR Pipeline (PyMuPDF + Tesseract)"]
        MLBatch["ML Training & Batch Scoring"]
    end

    subgraph Intelligence["AI & ML Modules"]
        MLInf["ML Inference Service (Scikit-learn)"]
        LangGraph["LangGraph Copilot Orchestrator"]
    end

    FastAPI --> MLInf
    FastAPI --> LangGraph
    LangGraph -->|"User-Scoped Deterministic Tools"| FastAPI
    FastAPI -->|"Enqueue Async Jobs"| Redis["Redis (Cache, Rate Limit, Broker)"]
    Redis --> Celery
    Celery --> DocPipe
    Celery --> MLBatch

    subgraph Storage["Persistence & Private Files"]
        PG["PostgreSQL 16 + pgvector (NUMERIC 19,4 Ledger)"]
        PrivFS["Private Encrypted/Isolated Document Storage"]
    end

    FastAPI --> PG
    FastAPI --> PrivFS
    Celery --> PG
    Celery --> PrivFS
    MLBatch --> PG
```

### 2.2 Backend Internal Modules (Modular Monolith)

```mermaid
flowchart LR
    API["api/v1/ (Route Handlers & Auth Dependencies)"]
    MW["middleware/ (RequestID, Logging Redaction, RateLimit)"]
    SEC["security/ (Argon2id, JWT, Refresh Rotation, RBAC/Scope)"]
    SCH["schemas/ (Pydantic v2 + Decimal Validation)"]
    SVC["services/ (Business Logic & Transaction Boundaries)"]
    REPO["repositories/ (User-Scoped SQLAlchemy Queries)"]
    MOD["models/ (SQLAlchemy ORM + NUMERIC 19,4)"]
    ML_IF["ml/inference/ (Categorizer, Recurring, Anomaly, Forecast)"]
    AI_IF["ai/graphs/ (LangGraph + Tool Boundary + Guardrails)"]

    MW --> API
    API --> SEC
    API --> SCH
    API --> SVC
    SVC --> REPO
    REPO --> MOD
    SVC --> ML_IF
    SVC --> AI_IF
    AI_IF -->|"Authorized Tool Calls Only"| SVC
```

### 2.3 Data Ingestion Pipeline (Statements & Receipts)

```mermaid
flowchart TD
    Upload["User Uploads CSV, PDF Statement, or Receipt"] --> Validate["Validate Size, Extension, Magic Bytes & Auth"]
    Validate -->|"Invalid"| Reject["Return 400/422 Validation Error"]
    Validate -->|"Valid"| Hash["Compute SHA-256 Content Hash"]
    Hash -->|"Exact File Duplicate"| Reuse["Return Existing Import Job Status"]
    Hash -->|"New File"| StorePriv["Write to Private Storage + Create import_job (queued)"]
    StorePriv --> Enqueue["Enqueue Celery Ingestion Task"]
    Enqueue --> Parse["Branch: CSV Parser / PDF Text Extractor / Tesseract OCR"]
    Parse -->|"Encrypted or Unreadable"| FailJob["Mark Job failed + Actionable User Message"]
    Parse -->|"Extracted Rows"| RowFP["Compute Row Fingerprint & Deduplicate Against Ledger"]
    RowFP --> MLSuggest["Run ML Categorizer + Confidence Score"]
    MLSuggest --> Reconcile["Check Statement Closing Balance Reconciliation"]
    Reconcile --> Stage["Save Staged Rows (status: review_required)"]
    Stage --> UserReview["User Reviews, Edits & Confirms in UI"]
    UserReview -->|"Cancel"| Discard["Mark Job cancelled (Ledger Untouched)"]
    UserReview -->|"Confirm"| CommitTx["Atomic DB Transaction: Insert Verified Ledger + Audit Log"]
```

### 2.4 ML Lifecycle

```mermaid
flowchart LR
    DB["Verified User Ledger + Category Feedback"] --> Prep["Preprocessing & De-identification"]
    Prep --> Feat["Feature Engineering (Merchant Tokens, Cadence, Ratios)"]
    Feat --> Train["Versioned Training Pipeline (Scikit-learn)"]
    Train --> Eval["Offline Evaluation (F1, Calibration, MAE/MAPE)"]
    Eval -->|"Meets Quality Gate"| Reg["Model Registry (Version + Metadata + Metrics JSON)"]
    Eval -->|"Fails Gate"| RejectModel["Block Promotion & Alert"]
    Reg --> Inf["Backend Inference Adapter (Confidence + Fallback)"]
    Inf --> Feedback["User Corrections & Outcomes Logged"]
    Feedback --> DB
```

### 2.5 Agentic AI Execution (LangGraph)

```mermaid
flowchart TD
    UserMsg["Authenticated User Prompt"] --> Context["Bind Server-Verified user_id & Thread State"]
    Context --> GuardIn["Input Guardrails (Prompt Injection / Scope Check)"]
    GuardIn --> Router["LangGraph Planner / Intent Router"]
    Router -->|"Question / Analysis"| Tools["Invoke Read-Only Deterministic Backend Tools"]
    Router -->|"What-If Scenario"| SimTool["Invoke Isolated Simulation Engine (No Ledger Write)"]
    Router -->|"Context / Docs"| RAG["pgvector User-Scoped Retrieval"]
    Tools --> Synth["Synthesize Explanation Using Exact Tool Decimals"]
    SimTool --> Synth
    RAG --> Synth
    Router -->|"Write Intent (Budget/Goal/Category)"| Proposal["Create Pending Proposal Record"]
    Proposal --> ConfirmUI["Present Diff Card to User for Explicit Confirmation"]
    ConfirmUI -->|"User Approves"| ExecWrite["Execute Validated Backend Write + Audit Log"]
    ConfirmUI -->|"User Rejects"| CancelProp["Mark Proposal Rejected"]
    Synth --> GuardOut["Output Guardrails (No Unbacked Numbers / Disclaimers)"]
    GuardOut --> Resp["Return Response + Tool Provenance"]
```

### 2.6 Authentication and Authorisation Flow

```mermaid
sequenceDiagram
    participant Client as Web / Android Client
    participant API as FastAPI Auth Endpoint
    participant Sec as Security Service (Argon2id / JWT)
    participant DB as PostgreSQL (users, refresh_tokens, audit_logs)

    Client->>API: POST /api/v1/auth/login (email, password)
    API->>DB: Fetch user by normalized email
    API->>Sec: Verify password against Argon2id hash
    Sec-->>API: Valid
    API->>Sec: Mint Access JWT (15m, sub=user_id) + Refresh Token (14d)
    API->>DB: Store hashed Refresh Token + family_id + login audit event
    API-->>Client: 200 OK (access_token, refresh_token, user summary)

    Note over Client,API: Subsequent Protected Request
    Client->>API: GET /api/v1/accounts (Authorization: Bearer access_token)
    API->>Sec: Verify JWT signature, exp, token_type
    Sec-->>API: Trusted CurrentUser(id=user_id)
    API->>DB: SELECT * FROM accounts WHERE user_id = :trusted_user_id
    DB-->>API: User-isolated rows only
    API-->>Client: 200 OK

    Note over Client,API: Token Refresh & Replay Detection
    Client->>API: POST /api/v1/auth/refresh (refresh_token)
    API->>DB: Lookup hashed refresh_token
    alt Token already rotated / revoked
        API->>DB: Revoke entire token family + log security alert
        API-->>Client: 401 Unauthorized
    else Token active
        API->>DB: Mark old token rotated, issue new token in family
        API-->>Client: 200 OK (new access_token, new refresh_token)
    end
```

### 2.7 Web and Android Integration Architecture

```mermaid
flowchart TB
    OpenAPI["FastAPI Auto-Generated OpenAPI Schema (/api/v1/openapi.json)"]
    Export["scripts/export_openapi.py -> packages/contracts/openapi/openapi.v1.json"]
    Types["packages/shared-types (MoneyAmount, CurrencyCode, DTOs)"]
    Client["packages/api-client (Fetch Wrapper, Token Refresh Hook, Error Normalization)"]
    Tokens["packages/design-tokens (Colors, Typography, Spacing, Semantic States)"]

    OpenAPI --> Export
    Export -.->|"Contract Verification in CI"| Types
    Types --> Client
    Client --> Web["apps/web (Next.js App Router, Tailwind/CSS)"]
    Client --> Android["apps/android (Expo Router / React Native)"]
    Tokens --> Web
    Tokens --> Android
```

---

## 3. Infrastructure & Observability Design

- **Containers**: `postgres` (`pgvector/pgvector:pg16`), `redis` (`redis:7-alpine`), `backend` (FastAPI/Uvicorn), `web` (Next.js); Celery worker profile added when ingestion/ML async tasks are implemented in Phase 05+.
- **Logging**: Structured JSON logs with `timestamp`, `level`, `request_id`, `module`, `event`, and automatic redaction of sensitive keys (`password`, `token`, `authorization`, `secret`, `raw_text`, `account_number`).
- **Health Checks**:
  - `GET /api/v1/health`: Liveness probe (process alive, app metadata).
  - `GET /api/v1/health/ready`: Readiness probe (verifies critical backing dependencies when configured).
