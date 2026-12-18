"""Bounded LangGraph workflow for ArthIQ Financial Copilot."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, TypedDict, cast

from app.services.transaction_service import TransactionService
from langgraph.graph import END, StateGraph

from ai.guardrails.safety import (
    inspect_input_prompt,
    sanitize_and_validate_output,
    sanitize_untrusted_text,
)
from ai.providers.base import AgentPlan, LLMProvider
from ai.tools.registry import ToolExecutionContext, execute_registered_tool

MAX_GRAPH_TOOL_CALLS = 4


class CopilotGraphState(TypedDict):
    """Explicit state flowing through bounded LangGraph nodes."""

    user_message: str
    conversation_summary: str
    is_allowed: bool
    block_reason_code: str | None
    plan: dict[str, object] | None
    tool_results: list[dict[str, object]]
    tool_audit_logs: list[dict[str, object]]
    evidence_refs: list[dict[str, str]]
    proposal: dict[str, object] | None
    assistant_reply: str


@dataclass(frozen=True)
class CopilotTurnResult:
    """Completed graph execution result persisted by backend Copilot service."""

    assistant_reply: str
    is_blocked: bool
    block_reason_code: str | None
    tool_audit_logs: list[dict[str, object]]
    evidence_refs: list[dict[str, str]]
    proposal: dict[str, object] | None


def _build_validated_proposal(
    ctx: ToolExecutionContext, raw_proposal: dict[str, object] | None
) -> dict[str, object] | None:
    if not raw_proposal:
        return None
    p_type = str(raw_proposal.get("proposal_type", "")).strip()
    if p_type != "create_budget":
        return None

    name = sanitize_untrusted_text(str(raw_proposal.get("name", "Monthly Budget")), max_len=100)
    raw_amt = str(raw_proposal.get("limit_amount", "")).replace(",", "").strip()
    try:
        dec_amt = Decimal(raw_amt)
    except InvalidOperation:
        return None
    if dec_amt <= Decimal("0"):
        return None

    period_type = "weekly" if str(raw_proposal.get("period_type")) == "weekly" else "monthly"
    hint = str(raw_proposal.get("category_hint", "")).strip().lower()

    matched_category_ids: list[str] = []
    matched_category_names: list[str] = []
    if hint:
        cats = TransactionService(ctx.db).list_categories(ctx.trusted_user_id)
        for c in cats:
            if c.kind == "expense" and (
                hint in c.name.lower()
                or any(
                    tok in c.name.lower() or tok in c.slug for tok in hint.split() if len(tok) >= 3
                )
            ):
                matched_category_ids.append(str(c.id))
                matched_category_names.append(c.name)
                break

    diff_payload: dict[str, object] = {
        "name": name,
        "limit_amount": f"{dec_amt:.2f}",
        "currency": ctx.currency,
        "period_type": period_type,
        "alert_threshold_pct": 80,
        "category_ids": matched_category_ids,
        "category_names": matched_category_names,
    }
    scope_desc = (
        f"categories [{', '.join(matched_category_names)}]"
        if matched_category_names
        else "all active expense categories"
    )
    rationale = (
        f"Create {period_type} budget '{name}' capped at {ctx.currency} {dec_amt:,.2f} "
        f"covering {scope_desc} with an 80% warning alert threshold. Your financial ledger is "
        "unchanged until you explicitly approve this proposal."
    )
    return {
        "proposal_type": "create_budget",
        "diff_payload": diff_payload,
        "rationale": rationale,
    }


def run_copilot_graph(
    *,
    provider: LLMProvider,
    ctx: ToolExecutionContext,
    user_message: str,
    conversation_summary: str = "",
) -> CopilotTurnResult:
    """Compile and execute a bounded LangGraph workflow with deterministic tool safety."""

    def guardrail_input_node(state: CopilotGraphState) -> dict[str, Any]:
        check = inspect_input_prompt(state["user_message"])
        if not check.is_allowed:
            return {
                "is_allowed": False,
                "block_reason_code": check.block_reason_code,
                "assistant_reply": check.safe_refusal or "Request blocked by security guardrails.",
            }
        return {
            "is_allowed": True,
            "user_message": check.sanitized_message,
            "block_reason_code": None,
        }

    def route_after_guardrail(state: CopilotGraphState) -> str:
        return "blocked_end" if not state["is_allowed"] else "plan_tools"

    def blocked_end_node(state: CopilotGraphState) -> dict[str, Any]:
        return {"assistant_reply": sanitize_and_validate_output(state["assistant_reply"])}

    def plan_tools_node(state: CopilotGraphState) -> dict[str, Any]:
        plan: AgentPlan = provider.plan(
            user_message=state["user_message"],
            conversation_summary=state["conversation_summary"],
        )
        limited_calls = plan.tool_calls[:MAX_GRAPH_TOOL_CALLS]
        return {
            "plan": {
                "intent": plan.intent,
                "tool_calls": [
                    {"tool_name": c.tool_name, "arguments": c.arguments} for c in limited_calls
                ],
                "proposal_requested": plan.proposal_requested,
            }
        }

    def execute_tools_node(state: CopilotGraphState) -> dict[str, Any]:
        plan_dict = state.get("plan") or {}
        raw_calls: Any = plan_dict.get("tool_calls", [])
        results: list[dict[str, object]] = []
        audit_logs: list[dict[str, object]] = []
        evidence: list[dict[str, str]] = []

        for idx, call in enumerate(raw_calls):
            if idx >= MAX_GRAPH_TOOL_CALLS or not isinstance(call, dict):
                break
            tool_name = str(call.get("tool_name", ""))
            args = call.get("arguments")
            arg_dict = args if isinstance(args, dict) else {}
            outcome = execute_registered_tool(ctx, tool_name, arg_dict)
            results.append({"tool_name": outcome.tool_name, "result": outcome.result})
            audit_logs.append(
                {
                    "tool_name": outcome.tool_name,
                    "sanitized_args": outcome.sanitized_args,
                    "duration_ms": outcome.duration_ms,
                    "status": outcome.status,
                }
            )
            evidence.extend(outcome.evidence)

        return {
            "tool_results": results,
            "tool_audit_logs": audit_logs,
            "evidence_refs": evidence[:8],
        }

    def proposal_builder_node(state: CopilotGraphState) -> dict[str, Any]:
        plan_dict = state.get("plan") or {}
        raw_prop = plan_dict.get("proposal_requested")
        prop_dict = raw_prop if isinstance(raw_prop, dict) else None
        built = _build_validated_proposal(ctx, prop_dict)
        return {"proposal": built}

    def synthesize_node(state: CopilotGraphState) -> dict[str, Any]:
        raw_reply = provider.synthesize(
            user_message=state["user_message"],
            conversation_summary=state["conversation_summary"],
            tool_results=state["tool_results"],
            proposal=state["proposal"],
        )
        return {"assistant_reply": sanitize_and_validate_output(raw_reply)}

    graph = StateGraph(CopilotGraphState)
    graph.add_node("guardrail_input", guardrail_input_node)
    graph.add_node("blocked_end", blocked_end_node)
    graph.add_node("plan_tools", plan_tools_node)
    graph.add_node("execute_tools", execute_tools_node)
    graph.add_node("proposal_builder", proposal_builder_node)
    graph.add_node("synthesize", synthesize_node)

    graph.set_entry_point("guardrail_input")
    graph.add_conditional_edges(
        "guardrail_input",
        route_after_guardrail,
        {"blocked_end": "blocked_end", "plan_tools": "plan_tools"},
    )
    graph.add_edge("blocked_end", END)
    graph.add_edge("plan_tools", "execute_tools")
    graph.add_edge("execute_tools", "proposal_builder")
    graph.add_edge("proposal_builder", "synthesize")
    graph.add_edge("synthesize", END)

    compiled = graph.compile()
    initial_state: CopilotGraphState = {
        "user_message": user_message,
        "conversation_summary": conversation_summary,
        "is_allowed": True,
        "block_reason_code": None,
        "plan": None,
        "tool_results": [],
        "tool_audit_logs": [],
        "evidence_refs": [],
        "proposal": None,
        "assistant_reply": "",
    }
    final_state = cast(CopilotGraphState, compiled.invoke(cast(Any, initial_state)))

    return CopilotTurnResult(
        assistant_reply=final_state["assistant_reply"],
        is_blocked=not final_state["is_allowed"],
        block_reason_code=final_state["block_reason_code"],
        tool_audit_logs=final_state["tool_audit_logs"],
        evidence_refs=final_state["evidence_refs"],
        proposal=final_state["proposal"],
    )
