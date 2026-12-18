"""Configurable external HTTP LLM adapters (OpenAI, Gemini, Anthropic, Ollama)."""

from __future__ import annotations

import json
import os
from typing import Any

import httpx

from ai.prompts.registry import COPILOT_SYSTEM_POLICY
from ai.providers.base import AgentPlan, LLMProviderError
from ai.providers.deterministic import DeterministicGroundedProvider


class ExternalHTTPProvider:
    """Timeout-bounded, rate-limit-aware HTTP provider for external LLM APIs."""

    def __init__(
        self,
        *,
        provider: str,
        model: str,
        api_key: str,
        timeout_seconds: float = 15.0,
    ) -> None:
        self._provider = provider.strip().lower()
        self._model = model.strip()
        self._api_key = api_key.strip()
        self._timeout = timeout_seconds
        self._fallback_planner = DeterministicGroundedProvider()

    @property
    def provider_name(self) -> str:
        return self._provider

    @property
    def model_name(self) -> str:
        return self._model or f"{self._provider}-default"

    @property
    def is_live_llm(self) -> bool:
        return True

    def plan(self, *, user_message: str, conversation_summary: str) -> AgentPlan:
        # Use deterministic intent router for bounded, schema-safe tool selection
        return self._fallback_planner.plan(
            user_message=user_message,
            conversation_summary=conversation_summary,
        )

    def synthesize(
        self,
        *,
        user_message: str,
        conversation_summary: str,
        tool_results: list[dict[str, object]],
        proposal: dict[str, object] | None,
    ) -> str:
        if self._provider != "ollama" and not self._api_key:
            raise LLMProviderError(
                f"LLM provider '{self._provider}' is missing an API key.",
                error_code="LLM_NOT_CONFIGURED",
                status_code=503,
            )

        grounded_context = json.dumps(
            {
                "conversation_summary": conversation_summary,
                "tool_results": tool_results,
                "pending_proposal": proposal,
            },
            default=str,
        )
        prompt_payload = (
            f"<UNTRUSTED_DATA>\nUser question: {user_message}\n</UNTRUSTED_DATA>\n\n"
            f"Verified Backend Tool Outputs (Authoritative):\n{grounded_context}\n\n"
            "Write a concise, clear financial explanation citing ONLY the numbers above."
        )

        try:
            if self._provider == "openai":
                return self._call_openai(prompt_payload)
            if self._provider == "gemini":
                return self._call_gemini(prompt_payload)
            if self._provider == "anthropic":
                return self._call_anthropic(prompt_payload)
            if self._provider == "ollama":
                return self._call_ollama(prompt_payload)
        except LLMProviderError:
            raise
        except httpx.TimeoutException as exc:
            raise LLMProviderError(
                "The AI language provider timed out. Deterministic analytics remain available.",
                error_code="LLM_TIMEOUT",
                status_code=504,
            ) from exc
        except httpx.RequestError as exc:
            raise LLMProviderError(
                "Unable to reach the configured AI language provider.",
                error_code="LLM_UNREACHABLE",
                status_code=503,
            ) from exc

        raise LLMProviderError(
            f"Unsupported LLM provider '{self._provider}'.",
            error_code="LLM_UNSUPPORTED_PROVIDER",
            status_code=503,
        )

    def _handle_http_errors(self, resp: httpx.Response) -> None:
        if resp.status_code == 429:
            raise LLMProviderError(
                "AI language provider rate limit reached. Please retry shortly.",
                error_code="LLM_RATE_LIMITED",
                status_code=429,
                retry_after_seconds=30,
            )
        if resp.status_code in (401, 403):
            raise LLMProviderError(
                "Configured AI provider credentials were rejected.",
                error_code="LLM_AUTH_ERROR",
                status_code=503,
            )
        if resp.status_code >= 400:
            raise LLMProviderError(
                f"AI provider returned error status {resp.status_code}.",
                error_code="LLM_UPSTREAM_ERROR",
                status_code=503,
            )

    def _call_openai(self, user_content: str) -> str:
        model = self._model or "gpt-4o-mini"
        with httpx.Client(timeout=self._timeout) as client:
            resp = client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self._api_key}"},
                json={
                    "model": model,
                    "temperature": 0.1,
                    "messages": [
                        {"role": "system", "content": COPILOT_SYSTEM_POLICY},
                        {"role": "user", "content": user_content},
                    ],
                },
            )
            self._handle_http_errors(resp)
            data: dict[str, Any] = resp.json()
            return str(data["choices"][0]["message"]["content"])

    def _call_gemini(self, user_content: str) -> str:
        model = self._model or "gemini-2.0-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        with httpx.Client(timeout=self._timeout) as client:
            resp = client.post(
                url,
                headers={"x-goog-api-key": self._api_key},
                json={
                    "systemInstruction": {"parts": [{"text": COPILOT_SYSTEM_POLICY}]},
                    "contents": [{"role": "user", "parts": [{"text": user_content}]}],
                    "generationConfig": {"temperature": 0.1},
                },
            )
            self._handle_http_errors(resp)
            data: dict[str, Any] = resp.json()
            return str(data["candidates"][0]["content"]["parts"][0]["text"])

    def _call_anthropic(self, user_content: str) -> str:
        model = self._model or "claude-3-5-haiku-latest"
        with httpx.Client(timeout=self._timeout) as client:
            resp = client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": self._api_key,
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": model,
                    "max_tokens": 700,
                    "system": COPILOT_SYSTEM_POLICY,
                    "messages": [{"role": "user", "content": user_content}],
                },
            )
            self._handle_http_errors(resp)
            data: dict[str, Any] = resp.json()
            return str(data["content"][0]["text"])

    def _call_ollama(self, user_content: str) -> str:
        model = self._model or "llama3.1"
        base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
        with httpx.Client(timeout=self._timeout) as client:
            resp = client.post(
                f"{base}/api/chat",
                json={
                    "model": model,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": COPILOT_SYSTEM_POLICY},
                        {"role": "user", "content": user_content},
                    ],
                },
            )
            self._handle_http_errors(resp)
            data: dict[str, Any] = resp.json()
            return str(data["message"]["content"])
