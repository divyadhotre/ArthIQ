"""Backend orchestration for ArthIQ Agentic Financial Copilot & approval gates."""

from __future__ import annotations

import sys
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy.orm import Session

_REPO_ROOT = Path(__file__).resolve().parents[3]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from ai.agents.copilot import execute_copilot_turn  # noqa: E402
from ai.guardrails.safety import sanitize_untrusted_text  # noqa: E402
from ai.providers import LLMProviderError, build_llm_provider  # noqa: E402
from ai.tools.registry import ToolExecutionContext  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.core.exceptions import (  # noqa: E402
    ArthIQError,
    AuthorizationError,
    ConflictError,
    DomainValidationError,
    NotFoundError,
    RateLimitExceededError,
)
from app.models.ai import AIConversation, AIMessage, AIProposal  # noqa: E402
from app.repositories.ai_repo import AIRepository  # noqa: E402
from app.repositories.audit_repo import AuditRepository  # noqa: E402
from app.repositories.user_repo import UserRepository  # noqa: E402
from app.schemas.ai import (  # noqa: E402
    AIConversationDetailResponse,
    AIConversationListResponse,
    AIConversationSummaryResponse,
    AIEvidenceRefResponse,
    AIMessageResponse,
    AIProposalDecisionResponse,
    AIProposalListResponse,
    AIProposalResponse,
    AISendMessageResponse,
    AIToolActivityResponse,
)
from app.schemas.budgets import BudgetCreateRequest  # noqa: E402
from app.services.budget_service import BudgetService  # noqa: E402


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _to_conv_summary(conv: AIConversation) -> AIConversationSummaryResponse:
    return AIConversationSummaryResponse(
        id=conv.id,
        title=conv.title,
        status=conv.status,
        created_at=_to_utc(conv.created_at),
        updated_at=_to_utc(conv.updated_at),
    )


def _to_proposal_response(prop: AIProposal) -> AIProposalResponse:
    return AIProposalResponse(
        id=prop.id,
        conversation_id=prop.conversation_id,
        proposal_type=prop.proposal_type,
        diff_payload=prop.diff_payload,
        rationale=prop.rationale,
        status=prop.status,  # type: ignore[arg-type]
        decided_at=_to_utc(prop.decided_at) if prop.decided_at else None,
        created_at=_to_utc(prop.created_at),
    )


def _compact_context_summary(messages: list[AIMessage]) -> str:
    """Keep bounded conversation context without dumping raw ledger prose across turns."""
    recent_user_turns = [
        sanitize_untrusted_text(m.content, max_len=120) for m in messages[-6:] if m.role == "user"
    ]
    if not recent_user_turns:
        return ""
    return " | ".join(recent_user_turns)[:600]


class AICopilotService:
    """Enforces AI consent, tenant ownership, tool boundaries & human confirmation gates."""

    def __init__(self, db: Session, settings: Settings) -> None:
        self._db = db
        self._settings = settings
        self._repo = AIRepository(db)
        self._users = UserRepository(db)
        self._audit = AuditRepository(db)

    def _require_ai_consent_and_prefs(self, user_id: uuid.UUID) -> str:
        user = self._users.get_by_id(user_id)
        if user is None:
            raise NotFoundError("Authenticated user not found.")
        if user.preferences and not user.preferences.ai_copilot_enabled:
            raise AuthorizationError(
                "AI Copilot is disabled in your privacy settings. Enable it in Settings.",
                error_code="AI_COPILOT_DISABLED",
            )
        return user.profile.default_currency if user.profile else "INR"

    def list_conversations(self, user_id: uuid.UUID) -> AIConversationListResponse:
        rows = self._repo.list_conversations(user_id)
        return AIConversationListResponse(
            items=[_to_conv_summary(c) for c in rows],
            total=len(rows),
        )

    def create_conversation(
        self,
        user_id: uuid.UUID,
        *,
        title: str,
        request_id: str | None = None,
    ) -> AIConversationSummaryResponse:
        self._require_ai_consent_and_prefs(user_id)
        clean_title = sanitize_untrusted_text(title, max_len=160) or "Financial Copilot"
        conv = self._repo.create_conversation(user_id=user_id, title=clean_title)
        self._audit.record(
            user_id=user_id,
            action="ai.conversation.created",
            resource_type="ai_conversation",
            resource_id=str(conv.id),
            request_id=request_id,
        )
        self._db.commit()
        return _to_conv_summary(conv)

    def get_conversation_detail(
        self, user_id: uuid.UUID, conversation_id: uuid.UUID
    ) -> AIConversationDetailResponse:
        conv = self._repo.get_conversation(user_id, conversation_id)
        if conv is None:
            raise NotFoundError("AI conversation not found.")

        msgs = self._repo.list_messages(user_id, conversation_id)
        msg_ids = [m.id for m in msgs]
        logs_map = self._repo.list_tool_logs_for_messages(user_id, msg_ids)
        ev_map = self._repo.list_evidence_for_messages(user_id, msg_ids)
        proposals = self._repo.list_proposals(user_id, conversation_id=conversation_id)

        msg_responses = [
            AIMessageResponse(
                id=m.id,
                conversation_id=m.conversation_id,
                role=m.role,  # type: ignore[arg-type]
                content=m.content,
                tool_activity=[
                    AIToolActivityResponse(
                        tool_name=t.tool_name,
                        sanitized_args=t.sanitized_args,
                        duration_ms=t.duration_ms,
                        status=t.status,
                    )
                    for t in logs_map.get(m.id, [])
                ],
                evidence=[
                    AIEvidenceRefResponse(
                        reference_type=e.reference_type,
                        reference_id=e.reference_id,
                        label=e.label,
                    )
                    for e in ev_map.get(m.id, [])
                ],
                created_at=_to_utc(m.created_at),
            )
            for m in msgs
        ]
        return AIConversationDetailResponse(
            conversation=_to_conv_summary(conv),
            messages=msg_responses,
            proposals=[_to_proposal_response(p) for p in proposals],
        )

    def delete_conversation(
        self,
        user_id: uuid.UUID,
        conversation_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> dict[str, str]:
        conv = self._repo.get_conversation(user_id, conversation_id)
        if conv is None:
            raise NotFoundError("AI conversation not found.")
        self._repo.delete_conversation(conv)
        self._audit.record(
            user_id=user_id,
            action="ai.conversation.deleted",
            resource_type="ai_conversation",
            resource_id=str(conversation_id),
            request_id=request_id,
        )
        self._db.commit()
        return {"message": "Conversation deleted cleanly."}

    def send_message(
        self,
        user_id: uuid.UUID,
        conversation_id: uuid.UUID,
        content: str,
        *,
        request_id: str | None = None,
    ) -> AISendMessageResponse:
        currency = self._require_ai_consent_and_prefs(user_id)
        conv = self._repo.get_conversation(user_id, conversation_id)
        if conv is None:
            raise NotFoundError("AI conversation not found.")

        prior_msgs = self._repo.list_messages(user_id, conversation_id)
        summary = _compact_context_summary(prior_msgs)
        provider = build_llm_provider(
            provider=self._settings.llm_provider,
            model=self._settings.llm_model,
            api_key=self._settings.llm_api_key,
        )

        ctx = ToolExecutionContext(
            trusted_user_id=user_id,
            db=self._db,
            currency=currency,
        )
        try:
            turn = execute_copilot_turn(
                ctx=ctx,
                user_message=content,
                conversation_summary=summary,
                llm_provider=self._settings.llm_provider,
                llm_model=self._settings.llm_model,
                llm_api_key=self._settings.llm_api_key,
            )
        except LLMProviderError as exc:
            if exc.status_code == 429:
                raise RateLimitExceededError(
                    exc.message, retry_after_seconds=exc.retry_after_seconds or 30
                ) from exc
            raise ArthIQError(
                exc.message,
                status_code=exc.status_code,
                error_code=exc.error_code,
            ) from exc

        user_msg = self._repo.add_message(
            user_id=user_id,
            conversation_id=conversation_id,
            role="user",
            content=sanitize_untrusted_text(content, max_len=2000),
        )
        asst_msg = self._repo.add_message(
            user_id=user_id,
            conversation_id=conversation_id,
            role="assistant",
            content=turn.assistant_reply,
        )

        if conv.title == "Financial Copilot" and not prior_msgs:
            conv.title = sanitize_untrusted_text(content, max_len=60) or "Financial Copilot"
        self._repo.mark_conversation_touched(conv)

        tool_activity: list[AIToolActivityResponse] = []
        for log in turn.tool_audit_logs:
            raw_args = log["sanitized_args"]
            sanitized_args: dict[str, object] = dict(raw_args) if isinstance(raw_args, dict) else {}
            raw_dur = log["duration_ms"]
            dur_ms = int(raw_dur) if isinstance(raw_dur, int | float | str) else 0
            self._repo.add_tool_log(
                user_id=user_id,
                message_id=asst_msg.id,
                tool_name=str(log["tool_name"]),
                sanitized_args=sanitized_args,
                duration_ms=dur_ms,
                status=str(log["status"]),
            )
            tool_activity.append(
                AIToolActivityResponse(
                    tool_name=str(log["tool_name"]),
                    sanitized_args=sanitized_args,
                    duration_ms=dur_ms,
                    status=str(log["status"]),
                )
            )

        evidence_list: list[AIEvidenceRefResponse] = []
        for ev in turn.evidence_refs:
            self._repo.add_evidence_ref(
                user_id=user_id,
                message_id=asst_msg.id,
                reference_type=ev["reference_type"],
                reference_id=ev["reference_id"],
                label=ev["label"],
            )
            evidence_list.append(
                AIEvidenceRefResponse(
                    reference_type=ev["reference_type"],
                    reference_id=ev["reference_id"],
                    label=ev["label"],
                )
            )

        proposal_resp: AIProposalResponse | None = None
        if turn.proposal is not None:
            raw_diff = turn.proposal["diff_payload"]
            diff_payload: dict[str, object] = dict(raw_diff) if isinstance(raw_diff, dict) else {}
            created_prop = self._repo.create_proposal(
                user_id=user_id,
                conversation_id=conversation_id,
                proposal_type=str(turn.proposal["proposal_type"]),
                diff_payload=diff_payload,
                rationale=str(turn.proposal["rationale"]),
            )
            proposal_resp = _to_proposal_response(created_prop)

        self._audit.record(
            user_id=user_id,
            action="ai.message.blocked" if turn.is_blocked else "ai.message.processed",
            resource_type="ai_conversation",
            resource_id=str(conversation_id),
            metadata={
                "tools_called": [t.tool_name for t in tool_activity],
                "proposal_created": proposal_resp is not None,
                "blocked": turn.is_blocked,
            },
            request_id=request_id,
        )
        self._db.commit()

        return AISendMessageResponse(
            user_message=AIMessageResponse(
                id=user_msg.id,
                conversation_id=conversation_id,
                role="user",
                content=user_msg.content,
                created_at=_to_utc(user_msg.created_at),
            ),
            assistant_message=AIMessageResponse(
                id=asst_msg.id,
                conversation_id=conversation_id,
                role="assistant",
                content=asst_msg.content,
                tool_activity=tool_activity,
                evidence=evidence_list,
                created_at=_to_utc(asst_msg.created_at),
            ),
            proposal=proposal_resp,
            is_blocked=turn.is_blocked,
            block_reason_code=turn.block_reason_code,
            provider_name=provider.provider_name,
            model_name=provider.model_name,
        )

    def list_proposals(self, user_id: uuid.UUID) -> AIProposalListResponse:
        rows = self._repo.list_proposals(user_id)
        return AIProposalListResponse(
            items=[_to_proposal_response(p) for p in rows],
            total=len(rows),
        )

    def approve_proposal(
        self,
        user_id: uuid.UUID,
        proposal_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> AIProposalDecisionResponse:
        self._require_ai_consent_and_prefs(user_id)
        prop = self._repo.get_proposal(user_id, proposal_id, for_update=True)
        if prop is None:
            raise NotFoundError("AI proposal not found.")
        if prop.status != "pending_confirmation":
            raise ConflictError(
                f"Proposal is already '{prop.status}' and cannot be approved again.",
                error_code="PROPOSAL_ALREADY_DECIDED",
            )

        executed_id: uuid.UUID | None = None
        if prop.proposal_type == "create_budget":
            payload_dict = prop.diff_payload
            cat_ids = [uuid.UUID(str(cid)) for cid in (payload_dict.get("category_ids") or [])]  # type: ignore[attr-defined]
            period_raw = str(payload_dict.get("period_type", "monthly"))
            period_val: str = "weekly" if period_raw == "weekly" else "monthly"
            budget_res = BudgetService(self._db).create_budget(
                user_id,
                BudgetCreateRequest(
                    name=str(payload_dict["name"]),
                    limit_amount=Decimal(str(payload_dict["limit_amount"])),
                    currency=str(payload_dict.get("currency", "INR")),
                    period_type=period_val,  # type: ignore[arg-type]
                    alert_threshold_pct=int(str(payload_dict.get("alert_threshold_pct", 80))),
                    category_ids=cat_ids,
                ),
                request_id=request_id,
            )
            executed_id = budget_res.id
        else:
            raise DomainValidationError(f"Unsupported AI proposal type '{prop.proposal_type}'.")

        prop.status = "approved"
        prop.decided_at = datetime.now(UTC)
        self._audit.record(
            user_id=user_id,
            action="ai.proposal.approved",
            resource_type="ai_proposal",
            resource_id=str(prop.id),
            metadata={
                "proposal_type": prop.proposal_type,
                "executed_resource_id": str(executed_id) if executed_id else None,
            },
            request_id=request_id,
        )
        self._db.commit()
        return AIProposalDecisionResponse(
            proposal=_to_proposal_response(prop),
            executed_resource_id=executed_id,
            message="Proposal confirmed and executed via verified ledger service.",
        )

    def reject_proposal(
        self,
        user_id: uuid.UUID,
        proposal_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> AIProposalDecisionResponse:
        prop = self._repo.get_proposal(user_id, proposal_id, for_update=True)
        if prop is None:
            raise NotFoundError("AI proposal not found.")
        if prop.status != "pending_confirmation":
            raise ConflictError(
                f"Proposal is already '{prop.status}' and cannot be rejected.",
                error_code="PROPOSAL_ALREADY_DECIDED",
            )
        prop.status = "rejected"
        prop.decided_at = datetime.now(UTC)
        self._audit.record(
            user_id=user_id,
            action="ai.proposal.rejected",
            resource_type="ai_proposal",
            resource_id=str(prop.id),
            metadata={"proposal_type": prop.proposal_type},
            request_id=request_id,
        )
        self._db.commit()
        return AIProposalDecisionResponse(
            proposal=_to_proposal_response(prop),
            executed_resource_id=None,
            message="Proposal rejected; no financial records were modified.",
        )
