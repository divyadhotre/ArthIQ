"""Provider-independent LLM abstraction for ArthIQ Copilot."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


class LLMProviderError(Exception):
    """Structured external LLM error surfaced cleanly without leaking secrets."""

    def __init__(
        self,
        message: str,
        *,
        error_code: str = "LLM_PROVIDER_ERROR",
        status_code: int = 503,
        retry_after_seconds: int | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.error_code = error_code
        self.status_code = status_code
        self.retry_after_seconds = retry_after_seconds


@dataclass(frozen=True)
class PlannedToolCall:
    """Validated tool call planned prior to execution."""

    tool_name: str
    arguments: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class AgentPlan:
    """Structured plan returned by LLM or deterministic router."""

    intent: str
    tool_calls: list[PlannedToolCall]
    proposal_requested: dict[str, object] | None = None


class LLMProvider(Protocol):
    """Interface implemented by both deterministic test/offline and external HTTP providers."""

    @property
    def provider_name(self) -> str: ...

    @property
    def model_name(self) -> str: ...

    @property
    def is_live_llm(self) -> bool: ...

    def plan(self, *, user_message: str, conversation_summary: str) -> AgentPlan: ...

    def synthesize(
        self,
        *,
        user_message: str,
        conversation_summary: str,
        tool_results: list[dict[str, object]],
        proposal: dict[str, object] | None,
    ) -> str: ...
