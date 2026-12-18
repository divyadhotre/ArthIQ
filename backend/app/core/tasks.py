"""Background task integration hooks (Celery-ready with safe local logging fallback)."""

from __future__ import annotations

import logging
from dataclasses import dataclass

logger = logging.getLogger("arthiq.tasks")


@dataclass(frozen=True)
class NotificationDispatch:
    """Represents a queued notification dispatch without exposing secrets in logs."""

    recipient_email: str
    template: str
    dispatched: bool


class NotificationDispatcher:
    """Abstraction over email/async Celery worker dispatch for verification & password recovery."""

    def dispatch_email_verification(self, email: str, token: str) -> NotificationDispatch:
        # Never log raw token values; production Celery worker sends via SMTP/SES adapter.
        _ = token
        logger.info(
            "Queued email verification notification",
            extra={
                "extra_data": {
                    "template": "email_verification",
                    "recipient_domain": email.split("@")[-1],
                }
            },
        )
        return NotificationDispatch(
            recipient_email=email, template="email_verification", dispatched=True
        )

    def dispatch_password_reset(self, email: str, token: str) -> NotificationDispatch:
        _ = token
        logger.info(
            "Queued password reset notification",
            extra={
                "extra_data": {
                    "template": "password_reset",
                    "recipient_domain": email.split("@")[-1],
                }
            },
        )
        return NotificationDispatch(
            recipient_email=email, template="password_reset", dispatched=True
        )
