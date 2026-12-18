"""Repository for user-scoped AI conversations, messages, tool logs, and proposals."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.ai import (
    AIConversation,
    AIEvidenceReference,
    AIMessage,
    AIProposal,
    AIToolExecutionLog,
)


class AIRepository:
    """Enforces strict authenticated user ownership on every AI persistence query."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_conversations(self, user_id: uuid.UUID) -> list[AIConversation]:
        stmt = (
            select(AIConversation)
            .where(AIConversation.user_id == user_id, AIConversation.status != "deleted")
            .order_by(AIConversation.updated_at.desc())
            .limit(50)
        )
        return list(self._db.scalars(stmt).all())

    def get_conversation(
        self, user_id: uuid.UUID, conversation_id: uuid.UUID
    ) -> AIConversation | None:
        return self._db.scalar(
            select(AIConversation).where(
                AIConversation.id == conversation_id,
                AIConversation.user_id == user_id,
                AIConversation.status != "deleted",
            )
        )

    def create_conversation(self, *, user_id: uuid.UUID, title: str) -> AIConversation:
        conv = AIConversation(user_id=user_id, title=title, status="active")
        self._db.add(conv)
        self._db.flush()
        return conv

    def delete_conversation(self, conv: AIConversation) -> None:
        self._db.delete(conv)
        self._db.flush()

    def list_messages(self, user_id: uuid.UUID, conversation_id: uuid.UUID) -> list[AIMessage]:
        stmt = (
            select(AIMessage)
            .where(
                AIMessage.user_id == user_id,
                AIMessage.conversation_id == conversation_id,
            )
            .order_by(AIMessage.created_at.asc())
        )
        return list(self._db.scalars(stmt).all())

    def add_message(
        self,
        *,
        user_id: uuid.UUID,
        conversation_id: uuid.UUID,
        role: str,
        content: str,
    ) -> AIMessage:
        msg = AIMessage(
            user_id=user_id,
            conversation_id=conversation_id,
            role=role,
            content=content,
        )
        self._db.add(msg)
        self._db.flush()
        return msg

    def add_tool_log(
        self,
        *,
        user_id: uuid.UUID,
        message_id: uuid.UUID,
        tool_name: str,
        sanitized_args: dict[str, object],
        duration_ms: int,
        status: str,
    ) -> AIToolExecutionLog:
        row = AIToolExecutionLog(
            user_id=user_id,
            message_id=message_id,
            tool_name=tool_name,
            sanitized_args=sanitized_args,
            duration_ms=duration_ms,
            status=status,
        )
        self._db.add(row)
        self._db.flush()
        return row

    def list_tool_logs_for_messages(
        self, user_id: uuid.UUID, message_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[AIToolExecutionLog]]:
        if not message_ids:
            return {}
        rows = list(
            self._db.scalars(
                select(AIToolExecutionLog).where(
                    AIToolExecutionLog.user_id == user_id,
                    AIToolExecutionLog.message_id.in_(message_ids),
                )
            ).all()
        )
        grouped: dict[uuid.UUID, list[AIToolExecutionLog]] = {}
        for r in rows:
            grouped.setdefault(r.message_id, []).append(r)
        return grouped

    def add_evidence_ref(
        self,
        *,
        user_id: uuid.UUID,
        message_id: uuid.UUID,
        reference_type: str,
        reference_id: str,
        label: str,
    ) -> AIEvidenceReference:
        row = AIEvidenceReference(
            user_id=user_id,
            message_id=message_id,
            reference_type=reference_type,
            reference_id=reference_id[:128],
            label=label[:200],
        )
        self._db.add(row)
        self._db.flush()
        return row

    def list_evidence_for_messages(
        self, user_id: uuid.UUID, message_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[AIEvidenceReference]]:
        if not message_ids:
            return {}
        rows = list(
            self._db.scalars(
                select(AIEvidenceReference).where(
                    AIEvidenceReference.user_id == user_id,
                    AIEvidenceReference.message_id.in_(message_ids),
                )
            ).all()
        )
        grouped: dict[uuid.UUID, list[AIEvidenceReference]] = {}
        for r in rows:
            grouped.setdefault(r.message_id, []).append(r)
        return grouped

    def create_proposal(
        self,
        *,
        user_id: uuid.UUID,
        conversation_id: uuid.UUID,
        proposal_type: str,
        diff_payload: dict[str, object],
        rationale: str,
    ) -> AIProposal:
        prop = AIProposal(
            user_id=user_id,
            conversation_id=conversation_id,
            proposal_type=proposal_type,
            diff_payload=diff_payload,
            rationale=rationale,
            status="pending_confirmation",
        )
        self._db.add(prop)
        self._db.flush()
        return prop

    def list_proposals(
        self,
        user_id: uuid.UUID,
        *,
        conversation_id: uuid.UUID | None = None,
    ) -> list[AIProposal]:
        stmt = select(AIProposal).where(AIProposal.user_id == user_id)
        if conversation_id is not None:
            stmt = stmt.where(AIProposal.conversation_id == conversation_id)
        stmt = stmt.order_by(AIProposal.created_at.desc())
        return list(self._db.scalars(stmt).all())

    def get_proposal(
        self, user_id: uuid.UUID, proposal_id: uuid.UUID, *, for_update: bool = False
    ) -> AIProposal | None:
        stmt = select(AIProposal).where(
            AIProposal.id == proposal_id,
            AIProposal.user_id == user_id,
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def mark_conversation_touched(self, conv: AIConversation) -> None:
        conv.updated_at = datetime.now(UTC)
        self._db.flush()
