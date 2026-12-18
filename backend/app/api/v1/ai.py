"""Authenticated, rate-limited Agentic Financial Copilot endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id, rate_limit
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.ai import (
    AIConversationCreateRequest,
    AIConversationDetailResponse,
    AIConversationListResponse,
    AIConversationSummaryResponse,
    AIProposalDecisionResponse,
    AIProposalListResponse,
    AISendMessageRequest,
    AISendMessageResponse,
)
from app.services.ai_service import AICopilotService

router = APIRouter(prefix="/ai", tags=["AI Copilot"])


@router.get("/conversations", response_model=AIConversationListResponse)
def list_conversations(
    current_user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIConversationListResponse:
    return AICopilotService(db, settings).list_conversations(current_user.id)


@router.post(
    "/conversations",
    response_model=AIConversationSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: AIConversationCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIConversationSummaryResponse:
    return AICopilotService(db, settings).create_conversation(
        current_user.id, title=payload.title, request_id=request_id
    )


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetailResponse)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIConversationDetailResponse:
    return AICopilotService(db, settings).get_conversation_detail(current_user.id, conversation_id)


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return AICopilotService(db, settings).delete_conversation(
        current_user.id, conversation_id, request_id=request_id
    )


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=AISendMessageResponse,
    dependencies=[Depends(rate_limit("ai_message", max_requests=25, window_seconds=60))],
)
def send_copilot_message(
    conversation_id: uuid.UUID,
    payload: AISendMessageRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AISendMessageResponse:
    return AICopilotService(db, settings).send_message(
        current_user.id,
        conversation_id,
        payload.content,
        request_id=request_id,
    )


@router.get("/proposals", response_model=AIProposalListResponse)
def list_proposals(
    current_user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIProposalListResponse:
    return AICopilotService(db, settings).list_proposals(current_user.id)


@router.post(
    "/proposals/{proposal_id}/approve",
    response_model=AIProposalDecisionResponse,
    dependencies=[Depends(rate_limit("ai_proposal", max_requests=15, window_seconds=60))],
)
def approve_proposal(
    proposal_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIProposalDecisionResponse:
    return AICopilotService(db, settings).approve_proposal(
        current_user.id, proposal_id, request_id=request_id
    )


@router.post(
    "/proposals/{proposal_id}/reject",
    response_model=AIProposalDecisionResponse,
    dependencies=[Depends(rate_limit("ai_proposal", max_requests=15, window_seconds=60))],
)
def reject_proposal(
    proposal_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    request_id: str | None = Depends(get_request_id),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> AIProposalDecisionResponse:
    return AICopilotService(db, settings).reject_proposal(
        current_user.id, proposal_id, request_id=request_id
    )
