# ArthIQ — AI Agent & Copilot Architecture

**Version**: 1.0 (Phase 01 Baseline)
**Orchestrator**: LangGraph (`ai/graphs/`)
**Scope**: Phase 09 (Designed in Phase 01 for strict tool and security boundaries)

---

## 1. Core AI Safety & Integrity Rules

1. **LLM Is Never the Source of Truth**: The LLM cannot compute balances, sums, tax estimates, or forecast numbers from memory or prompt prose. Every numeric answer must originate from an executed deterministic backend tool.
2. **Server-Derived Identity**: Tool execution receives `trusted_user_id` from FastAPI's authenticated request context. The LLM schema for tools **does not expose** `user_id` as an editable argument.
3. **Human Confirmation Gate for All Writes**: The copilot may *propose* mutations (new budget, goal adjustment, transaction recategorization), creating a `Proposal` object in state `pending_confirmation`. Execution happens only when the user explicitly triggers the confirmation endpoint.
4. **RAG Is Context, Not Ledger**: `pgvector` retrieval surfaces relevant receipt text, user notes, or financial literacy guides—never authoritative balances or totals.

---

## 2. LangGraph Architecture (`ai/`)

- `ai/graphs/`: StateGraph definitions with explicit nodes:
  1. `guardrail_input`: Checks message length, prompt-injection patterns attempting to override scope/role, and user AI consent flag.
  2. `classify_and_plan`: Determines whether the request requires ledger queries, analytics, recurring/anomaly inspection, simulation, RAG context, or a write proposal.
  3. `execute_tools`: Calls strongly typed, read-only Python wrappers over backend services (`AccountService`, `AnalyticsService`, `ForecastService`, `SimulationService`).
  4. `proposal_builder` (when write intent detected): Constructs a structured JSON diff (`before`, `after`, `rationale`) persisted as `ai_proposals(status='pending_confirmation')`.
  5. `synthesize_response`: Formats natural-language explanation referencing exact tool return values and uncertainty flags.
  6. `guardrail_output`: Verifies response attaches tool provenance, avoids regulated investment advice ("buy stock X"), and flags any unavailable data honestly.

---

## 3. Authorised Tool Catalogue (Planned for Phase 09)

| Tool Name | Access | Underlying Backend Service | Description |
| :--- | :--- | :--- | :--- |
| `get_account_balances` | Read-only | `AccountService` | Exact current balances per account in `INR` |
| `get_cashflow_summary` | Read-only | `AnalyticsService` | Transfer-neutral income, expenses, refunds, net savings for date range |
| `get_category_breakdown` | Read-only | `AnalyticsService` | Spend by category with percentages |
| `get_budget_status` | Read-only | `BudgetService` | Active budgets, spent amount, remaining runway |
| `get_goals_progress` | Read-only | `GoalService` | Goal targets, saved amounts, required monthly rate |
| `get_recurring_and_anomalies` | Read-only | `MLService` | Confirmed recurring bills & flagged unusual transactions |
| `get_cashflow_forecast` | Read-only | `ForecastService` | 30/60/90-day `p10/p50/p90` projections + sufficiency flag |
| `run_purchase_simulation` | Read-only (isolated) | `SimulationService` | Non-mutating impact analysis of purchase/EMI/budget change |
| `search_financial_context` | Read-only | `RAGService` (`pgvector`) | User-scoped receipt notes & curated financial education snippets |
| `propose_budget_or_goal_change` | Proposal-only | `ProposalService` | Creates `pending_confirmation` write proposal; does not mutate ledger |

---

## 4. Failure & Degraded Modes

- If the external/configured LLM provider is disabled (`LLM_PROVIDER=none`) or unreachable, the `/api/v1/ai/*` endpoint returns a clean `503` / structured fallback directing the user to deterministic Analytics and Simulation views—never fabricating an AI response.
- Every conversation turn records `tool_calls_audit` (tool name, sanitized parameters, execution time, success/error) for debugging and evaluation (`ai/evaluations/`).

---

## 6. Implemented Agentic Copilot Modules (Prompt 08)

- **LangGraph Orchestration (`ai/graphs/copilot_graph.py`)**: Compiled bounded `StateGraph` (`guardrail_input` -> conditional `blocked_end` / `plan_tools` -> `execute_tools` capped at `MAX_GRAPH_TOOL_CALLS = 4` -> `proposal_builder` -> `synthesize` -> `END`).
- **Provider Abstraction (`ai/providers/`)**:
  - `DeterministicGroundedProvider` (`provider="none"`, default offline/CI mode) routing intents to authorised backend tools and strict confirmation-gated `create_budget` proposals without external API keys.
  - `ExternalHTTPProvider` (`openai`, `gemini`, `anthropic`, `ollama`) with `15s` request timeouts, secret redaction, and structured `429` / `503` / `504` error mapping.
- **Authorised Tools (`ai/tools/registry.py`)**: Nine read-only tools using Pydantic `extra="forbid"` schemas (`user_id` rejected from model arguments) and runtime `ToolExecutionContext(trusted_user_id, db, currency)`.
- **Scoped Retrieval (`ai/retrieval/knowledge_retriever.py`)**: Curated product-concept explanations plus strict pre-vectorization tenant-isolated (`owner_user_id == trusted_user_id`) document/note TF-IDF retrieval with explicit `MIN_RETRIEVAL_SCORE = 0.20` abstention.
- **Guardrails (`ai/guardrails/safety.py`)**: Prompt-injection detection, cross-tenant probe rejection, prohibited bank-password/transfer blocking, `<UNTRUSTED_DATA>` delimiter sanitization, and accidental API-secret scrubbing on outputs.
- **Consent & Persistence (`backend/app/services/ai_service.py`, `backend/app/api/v1/ai.py`)**: Checks `UserPreference.ai_copilot_enabled` (`403 AI_COPILOT_DISABLED`), stores conversation threads, tool logs, evidence references, and `pending_confirmation` proposals in PostgreSQL (`ai_*` tables), and executes confirmed budget creation only via explicit `POST /api/v1/ai/proposals/{id}/approve`.

