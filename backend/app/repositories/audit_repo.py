"""Repository for immutable security and financial audit events."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.logging import redact_sensitive
from app.models.identity import AuditEvent


class AuditRepository:
    """Persists sanitized audit events without storing raw secrets."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def record(
        self,
        *,
        user_id: uuid.UUID | None,
        action: str,
        resource_type: str,
        resource_id: str | None = None,
        outcome: str = "success",
        request_id: str | None = None,
        ip_address: str | None = None,
        metadata: dict[str, object] | None = None,
    ) -> AuditEvent:
        sanitized_meta = redact_sensitive(metadata or {})
        event = AuditEvent(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            request_id=request_id,
            ip_address=ip_address,
            metadata_json=sanitized_meta if isinstance(sanitized_meta, dict) else {},
        )
        self._db.add(event)
        self._db.flush()
        return event

    def list_for_user(self, user_id: uuid.UUID, *, limit: int = 50) -> list[AuditEvent]:
        stmt = (
            select(AuditEvent)
            .where(AuditEvent.user_id == user_id)
            .order_by(AuditEvent.created_at.desc())
            .limit(limit)
        )
        return list(self._db.scalars(stmt).all())
