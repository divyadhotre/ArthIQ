"""FastAPI application factory and entrypoint for ArthIQ."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import ArthIQError, RateLimitExceededError
from app.core.logging import configure_logging, request_id_ctx
from app.core.rate_limit import RedisSlidingWindowRateLimiter, SlidingWindowRateLimiter
from app.middleware.request_context import RequestContextMiddleware
from app.schemas.common import ErrorDetail, ErrorResponse

OPENAPI_TAGS = [
    {"name": "Health", "description": "Liveness and readiness diagnostics."},
    {
        "name": "Authentication",
        "description": "Registration, login, rotating refresh tokens, and recovery.",
    },
    {"name": "Users", "description": "Authenticated user profile and preferences."},
    {
        "name": "Accounts",
        "description": "Financial accounts, opening balances, and derived balances.",
    },
    {
        "name": "Transactions",
        "description": "Authoritative Decimal ledger, transfers, refunds, search, and summaries.",
    },
    {
        "name": "Imports",
        "description": (
            "CSV/PDF statement and receipt OCR upload, staging review, and atomic commit."
        ),
    },
    {
        "name": "Budgets",
        "description": (
            "User-scoped category budgets and active-cycle Decimal expenditure tracking."
        ),
    },
    {
        "name": "Savings Goals",
        "description": (
            "Target savings goals and earmarked contributions without mutating ledger balances."
        ),
    },
    {
        "name": "ML Intelligence",
        "description": (
            "Categorisation, merchant resolution, anomaly detection, recurring detection, "
            "forecasting, budget-overrun risk, and behaviour intelligence."
        ),
    },
    {
        "name": "AI Copilot",
        "description": (
            "LangGraph tool-grounded conversational assistant and "
            "confirmation-gated write proposals."
        ),
    },
]


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the ArthIQ FastAPI application."""
    resolved_settings = settings or get_settings()
    configure_logging(level=resolved_settings.log_level, log_format=resolved_settings.log_format)

    docs_url = "/docs" if resolved_settings.app_env in ("development", "test") else None
    redoc_url = "/redoc" if resolved_settings.app_env in ("development", "test") else None

    application = FastAPI(
        title=f"{resolved_settings.app_name} API",
        version=resolved_settings.app_version,
        description=(
            "ArthIQ — AI-powered personal financial intelligence platform backend. "
            "Authoritative PostgreSQL Decimal ledger, Argon2id auth, and user-isolated API."
        ),
        openapi_url=f"{resolved_settings.api_v1_prefix}/openapi.json",
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_tags=OPENAPI_TAGS,
    )
    application.state.settings = resolved_settings
    application.state.rate_limiter = (
        RedisSlidingWindowRateLimiter(resolved_settings.redis_url)
        if resolved_settings.rate_limit_backend == "redis"
        else SlidingWindowRateLimiter()
    )
    application.dependency_overrides[get_settings] = lambda: resolved_settings

    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
    )

    @application.exception_handler(ArthIQError)
    async def arthiq_exception_handler(_request: Request, exc: ArthIQError) -> JSONResponse:
        headers: dict[str, str] = {}
        if isinstance(exc, RateLimitExceededError):
            headers["Retry-After"] = str(exc.retry_after_seconds)
        payload = ErrorResponse(
            error=ErrorDetail(
                code=exc.error_code,
                message=exc.message,
                details=exc.details,
                request_id=request_id_ctx.get(),
            )
        )
        return JSONResponse(
            status_code=exc.status_code, content=payload.model_dump(), headers=headers
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        payload = ErrorResponse(
            error=ErrorDetail(
                code=f"HTTP_{exc.status_code}",
                message=str(exc.detail),
                request_id=request_id_ctx.get(),
            )
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = [
            {
                "loc": [str(part) for part in err.get("loc", ())],
                "msg": str(err.get("msg", "")),
                "type": str(err.get("type", "")),
            }
            for err in exc.errors()
        ]
        payload = ErrorResponse(
            error=ErrorDetail(
                code="VALIDATION_ERROR",
                message="Request validation failed",
                details=details,
                request_id=request_id_ctx.get(),
            )
        )
        return JSONResponse(status_code=422, content=payload.model_dump())

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
        payload = ErrorResponse(
            error=ErrorDetail(
                code="INTERNAL_ERROR",
                message="An internal server error occurred.",
                request_id=request_id_ctx.get(),
            )
        )
        return JSONResponse(status_code=500, content=payload.model_dump())

    application.include_router(api_v1_router, prefix=resolved_settings.api_v1_prefix)
    return application


app = create_app()
