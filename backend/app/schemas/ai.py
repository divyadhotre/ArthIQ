"""Pydantic schemas for ArthIQ Agentic Financial Copilot."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AIConversationCreateRequest(BaseModel):
    title: str = Field(default="Financial Copilot", min_length=1, max_length=160)


class AIConversationSummaryResponse(BaseModel):
    id: uuid.UUID
    title: str
    status: str
    created_at: datetime
    updated_at: datetime


class AIConversationListResponse(BaseModel):
    items: list[AIConversationSummaryResponse]
    total: int


class AIToolActivityResponse(BaseModel):
    tool_name: str
    sanitized_args: dict[str, object]
    duration_ms: int
    status: str


class AIEvidenceRefResponse(BaseModel):
    reference_type: str
    reference_id: str
    label: str


class AIProposalResponse(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    proposal_type: str
    diff_payload: dict[str, object]
    rationale: str
    status: Literal["pending_confirmation", "approved", "rejected", "expired"]
    decided_at: datetime | None
    created_at: datetime


class AIMessageResponse(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: Literal["user", "assistant", "system"]
    content: str
    tool_activity: list[AIToolActivityResponse] = Field(default_factory=list)
    evidence: list[AIEvidenceRefResponse] = Field(default_factory=list)
    created_at: datetime


class AIConversationDetailResponse(BaseModel):
    conversation: AIConversationSummaryResponse
    messages: list[AIMessageResponse]
    proposals: list[AIProposalResponse]


class AISendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class AISendMessageResponse(BaseModel):
    user_message: AIMessageResponse
    assistant_message: AIMessageResponse
    proposal: AIProposalResponse | None = None
    is_blocked: bool = False
    block_reason_code: str | None = None
    provider_name: str
    model_name: str


class AIProposalDecisionResponse(BaseModel):
    proposal: AIProposalResponse
    executed_resource_id: uuid.UUID | None = None
    message: str


class AIProposalListResponse(BaseModel):
    items: list[AIProposalResponse]
    total: int
