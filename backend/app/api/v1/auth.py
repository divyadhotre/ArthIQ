"""Authentication API endpoints under /api/v1/auth."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthenticatedUser,
    get_client_ip,
    get_current_user,
    get_request_id,
    rate_limit,
)
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth_register", max_requests=10, window_seconds=60))],
    summary="Register a new user account",
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    service = AuthService(db, settings)
    return service.register(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit("auth_login", max_requests=15, window_seconds=60))],
    summary="Authenticate with email and password",
)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    service = AuthService(db, settings)
    return service.login(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )


@router.post(
    "/refresh",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit("auth_refresh", max_requests=30, window_seconds=60))],
    summary="Rotate refresh token and issue new access token",
)
def refresh_token(
    payload: RefreshTokenRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    service = AuthService(db, settings)
    return service.refresh(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )


@router.post(
    "/logout",
    response_model=MessageResponse,
    summary="Revoke current or all refresh token sessions",
)
def logout(
    payload: LogoutRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    service = AuthService(db, settings)
    service.logout(
        user_id=current_user.id,
        payload=payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Session logged out.")


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(rate_limit("auth_forgot_pwd", max_requests=5, window_seconds=60))],
    summary="Initiate password reset without disclosing email existence",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    service = AuthService(db, settings)
    service.forgot_password(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
    )
    return MessageResponse(
        message="If an account matches that email, password reset instructions have been queued."
    )


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth_reset_pwd", max_requests=5, window_seconds=60))],
    summary="Complete password reset using time-limited recovery token",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    service = AuthService(db, settings)
    service.reset_password(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Password updated and existing sessions revoked.")


@router.post(
    "/verify-email",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth_verify_email", max_requests=10, window_seconds=60))],
    summary="Verify user email address using time-limited token",
)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    service = AuthService(db, settings)
    service.verify_email(
        payload,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Email verified successfully.")
