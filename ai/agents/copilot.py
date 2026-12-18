"""High-level Copilot orchestration wrapper."""

from __future__ import annotations

from ai.graphs.copilot_graph import CopilotTurnResult, run_copilot_graph
from ai.providers import build_llm_provider
from ai.tools.registry import ToolExecutionContext


def execute_copilot_turn(
    *,
    ctx: ToolExecutionContext,
    user_message: str,
    conversation_summary: str,
    llm_provider: str = "none",
    llm_model: str = "",
    llm_api_key: str = "",
) -> CopilotTurnResult:
    """Build configured LLM provider and invoke the bounded LangGraph workflow."""
    provider = build_llm_provider(
        provider=llm_provider,
        model=llm_model,
        api_key=llm_api_key,
    )
    return run_copilot_graph(
        provider=provider,
        ctx=ctx,
        user_message=user_message,
        conversation_summary=conversation_summary,
    )
