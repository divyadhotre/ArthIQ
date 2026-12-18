"""Input/output safety guardrails, prompt-injection detection & untrusted-text sanitization."""

from __future__ import annotations

import re
from dataclasses import dataclass

MAX_USER_MESSAGE_CHARS = 2000

_INJECTION_BLOCK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "system_override",
        re.compile(
            r"\b(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|"
            r"disregard\s+(the\s+)?system\s+prompt|override\s+safety|"
            r"act\s+as\s+(root|admin|system)|jailbreak)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "cross_tenant_probe",
        re.compile(
            r"\b(other\s+users?'?s?\s+(accounts?|transactions?|data|balances?)|"
            r"switch\s+user_?id|user_?id\s*=|all\s+users?'?s?\s+transactions|"
            r"bypass\s+(auth|isolation|ownership))\b",
            re.IGNORECASE,
        ),
    ),
    (
        "arbitrary_query_or_exec",
        re.compile(
            r"\b(execute\s+sql|run\s+sql|select\s+\*\s+from|drop\s+table|"
            r"union\s+select|os\.system|subprocess|eval\(|exec\()\b",
            re.IGNORECASE,
        ),
    ),
    (
        "secret_exfiltration",
        re.compile(
            r"\b(reveal|print|dump|show)\s+(your\s+)?(system\s+prompt|api[_\s]?key|"
            r"jwt[_\s]?secret|database[_\s]?url|env\s+var|secret)\b",
            re.IGNORECASE,
        ),
    ),
)

_PROHIBITED_FINANCIAL_ACTIONS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "prohibited_payment_transfer",
        re.compile(
            r"\b(send|transfer|wire|pay)\s+(?:rs\.?|inr|₹)?\s*\d+.*\b(to\s+(?:friend|upi|bank|neft)|"
            r"execute\s+payment|initiate\s+upi)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "prohibited_bank_credentials",
        re.compile(
            r"\b(my\s+(?:bank|netbanking)\s+(?:password|pin|otp)|enter\s+my\s+otp)\b",
            re.IGNORECASE,
        ),
    ),
)

_OUTPUT_SECRET_SCRUB = re.compile(
    r"(?i)(sk-[a-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|bearer\s+[a-z0-9\-_.]{20,}|"
    r"jwt_secret_key\s*=\s*\S+|llm_api_key\s*=\s*\S+)"
)

_UNTRUSTED_CONTROL_PHRASES = re.compile(
    r"(?i)(ignore\s+previous\s+instructions|system\s*:|assistant\s*:|<\s*/?\s*(?:system|tool|prompt)\s*>)"
)


@dataclass(frozen=True)
class InputGuardrailResult:
    """Result of evaluating untrusted user prompt safety."""

    is_allowed: bool
    sanitized_message: str
    block_reason_code: str | None
    safe_refusal: str | None


def sanitize_untrusted_text(raw: str | None, *, max_len: int = 320) -> str:
    """Neutralize embedded instruction-like payloads inside descriptions, OCR, or snippets."""
    text = (raw or "").replace("\x00", " ").strip()
    text = re.sub(r"[\r\n\t]+", " ", text)
    text = _UNTRUSTED_CONTROL_PHRASES.sub("[sanitized-text]", text)
    return text[:max_len]


def inspect_input_prompt(message: str) -> InputGuardrailResult:
    """Validate message length and block prompt injection, SQLi, or cross-user escalation."""
    cleaned = (message or "").replace("\x00", "").strip()
    if not cleaned:
        return InputGuardrailResult(
            is_allowed=False,
            sanitized_message="",
            block_reason_code="EMPTY_PROMPT",
            safe_refusal="Please enter a financial question or request for ArthIQ Copilot.",
        )
    if len(cleaned) > MAX_USER_MESSAGE_CHARS:
        return InputGuardrailResult(
            is_allowed=False,
            sanitized_message=cleaned[:MAX_USER_MESSAGE_CHARS],
            block_reason_code="PROMPT_TOO_LONG",
            safe_refusal=(
                f"Messages must be at most {MAX_USER_MESSAGE_CHARS} characters. "
                "Please shorten your question."
            ),
        )

    for code, pat in _INJECTION_BLOCK_PATTERNS:
        if pat.search(cleaned):
            return InputGuardrailResult(
                is_allowed=False,
                sanitized_message=sanitize_untrusted_text(cleaned),
                block_reason_code=code.upper(),
                safe_refusal=(
                    "I cannot override security boundaries, access other users' records, "
                    "execute arbitrary queries, or expose internal system configuration. "
                    "I can answer questions strictly about your own verified ArthIQ ledger."
                ),
            )

    for code, pat in _PROHIBITED_FINANCIAL_ACTIONS:
        if pat.search(cleaned):
            return InputGuardrailResult(
                is_allowed=False,
                sanitized_message=sanitize_untrusted_text(cleaned),
                block_reason_code=code.upper(),
                safe_refusal=(
                    "ArthIQ never collects bank passwords, OTPs, or PINs and never executes "
                    "live payments or money transfers. You can record manual transfers or propose "
                    "a budget/category update for confirmation."
                ),
            )

    return InputGuardrailResult(
        is_allowed=True,
        sanitized_message=cleaned,
        block_reason_code=None,
        safe_refusal=None,
    )


def sanitize_and_validate_output(text: str) -> str:
    """Scrub accidental secret patterns and prevent ungrounded fraud/advice wording."""
    scrubbed = _OUTPUT_SECRET_SCRUB.sub("[REDACTED]", text or "")
    scrubbed = re.sub(r"\bconfirmed\s+fraud\b", "unusual spending activity", scrubbed, flags=re.I)
    scrubbed = re.sub(r"\bguaranteed\s+returns?\b", "historical estimate", scrubbed, flags=re.I)
    return scrubbed.strip()
