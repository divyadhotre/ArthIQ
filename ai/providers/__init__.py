"""Factory selecting configured external LLM provider or deterministic offline provider."""

from __future__ import annotations

from ai.providers.base import AgentPlan, LLMProvider, LLMProviderError, PlannedToolCall
from ai.providers.deterministic import DeterministicGroundedProvider
from ai.providers.http_adapters import ExternalHTTPProvider


def build_llm_provider(
    *,
    provider: str = "none",
    model: str = "",
    api_key: str = "",
    timeout_seconds: float = 15.0,
) -> LLMProvider:
    """Instantiate configured provider cleanly; defaults to deterministic offline grounded mode."""
    normalized = (provider or "none").strip().lower()
    if normalized in ("none", "", "deterministic", "mock"):
        return DeterministicGroundedProvider()
    return ExternalHTTPProvider(
        provider=normalized,
        model=model,
        api_key=api_key,
        timeout_seconds=timeout_seconds,
    )


__all__ = [
    "AgentPlan",
    "DeterministicGroundedProvider",
    "ExternalHTTPProvider",
    "LLMProvider",
    "LLMProviderError",
    "PlannedToolCall",
    "build_llm_provider",
]
