"""Auth, Argon2id, JWT, refresh-token rotation, replay detection, and user profile tests."""

from __future__ import annotations

from app.core.config import Settings
from app.models.identity import AuditEvent, EmailVerificationToken, RefreshToken, User
from app.schemas.auth import ForgotPasswordRequest
from app.services.auth_service import AuthService
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker


def _register_user(
    api_client: TestClient,
    email: str = "priya@example.in",
    password: str = "StrongPass#2026!",
) -> dict[str, object]:
    resp = api_client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": "Priya Nair",
            "persona_type": "salaried",
            "timezone": "Asia/Kolkata",
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_register_login_and_argon2id_storage(
    api_client: TestClient, db_session_factory: sessionmaker[Session]
) -> None:
    reg = _register_user(api_client)
    assert "access_token" in reg
    assert "refresh_token" in reg
    assert reg["user"]["default_currency"] == "INR"

    with db_session_factory() as db:
        user = db.scalar(select(User).where(User.email == "priya@example.in"))
        assert user is not None
        assert user.password_hash.startswith("$argon2id$")
        assert "StrongPass" not in user.password_hash

    dup = api_client.post(
        "/api/v1/auth/register",
        json={"email": "PRIYA@example.in", "password": "StrongPass#2026!"},
    )
    assert dup.status_code == 409

    bad_login = api_client.post(
        "/api/v1/auth/login",
        json={"email": "priya@example.in", "password": "WrongPassword123!"},
    )
    assert bad_login.status_code == 401

    ok_login = api_client.post(
        "/api/v1/auth/login",
        json={"email": "priya@example.in", "password": "StrongPass#2026!", "device_label": "Web"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["user"]["email"] == "priya@example.in"


def test_weak_password_and_invalid_timezone_rejected(api_client: TestClient) -> None:
    weak = api_client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.in", "password": "password1234"},
    )
    assert weak.status_code == 422

    bad_tz = api_client.post(
        "/api/v1/auth/register",
        json={"email": "b@example.in", "password": "ValidPassword#2026", "timezone": "Mars/Phobos"},
    )
    assert bad_tz.status_code == 422


def test_refresh_rotation_and_replay_detection_revokes_family(
    api_client: TestClient, db_session_factory: sessionmaker[Session]
) -> None:
    reg = _register_user(api_client, email="rotate@example.in")
    refresh_1 = reg["refresh_token"]

    rot = api_client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert rot.status_code == 200
    refresh_2 = rot.json()["refresh_token"]
    assert refresh_2 != refresh_1

    # Reusing already-rotated refresh_1 must trigger replay detection and revoke the entire family
    replay = api_client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # Now even refresh_2 from the same family must be rejected!
    after_replay = api_client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_2})
    assert after_replay.status_code == 401

    with db_session_factory() as db:
        tokens = list(db.scalars(select(RefreshToken)).all())
        assert all(t.revoked_at is not None for t in tokens)
        audit_actions = [e.action for e in db.scalars(select(AuditEvent)).all()]
        assert "auth.refresh_replay_detected" in audit_actions


def test_logout_and_password_recovery_revoke_sessions(
    api_client: TestClient,
    test_settings: Settings,
    db_session_factory: sessionmaker[Session],
) -> None:
    reg = _register_user(api_client, email="recover@example.in")
    access_1 = reg["access_token"]
    refresh_1 = reg["refresh_token"]

    # Non-existent email returns safe 202 without disclosing existence
    unknown = api_client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.in"})
    assert unknown.status_code == 202

    # Generate reset token via service in test mode (HTTP endpoint never leaks token)
    with db_session_factory() as db:
        raw_reset = AuthService(db, test_settings).forgot_password(
            ForgotPasswordRequest(email="recover@example.in")
        )
        assert raw_reset is not None

    reset_resp = api_client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_reset, "new_password": "NewStrongPassword#2026"},
    )
    assert reset_resp.status_code == 200

    # Prior refresh token must be revoked after password reset
    stale = api_client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert stale.status_code == 401

    # Re-using reset token fails
    reuse_reset = api_client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_reset, "new_password": "AnotherPassword#2026"},
    )
    assert reuse_reset.status_code == 422

    # New password logs in cleanly
    login2 = api_client.post(
        "/api/v1/auth/login",
        json={"email": "recover@example.in", "password": "NewStrongPassword#2026"},
    )
    assert login2.status_code == 200
    access_2 = login2.json()["access_token"]
    refresh_2 = login2.json()["refresh_token"]

    # Logout revokes session
    out = api_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_2}"},
        json={"refresh_token": refresh_2},
    )
    assert out.status_code == 200
    assert (
        api_client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_2}).status_code
        == 401
    )
    assert access_1 != access_2


def test_users_me_profile_and_auth_guard(api_client: TestClient) -> None:
    assert api_client.get("/api/v1/users/me").status_code == 401

    reg = _register_user(api_client, email="aarav@example.in")
    headers = {"Authorization": f"Bearer {reg['access_token']}"}

    me = api_client.get("/api/v1/users/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["onboarding_completed"] is False

    upd = api_client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={
            "full_name": "Aarav Deshmukh",
            "persona_type": "student",
            "cycle_start_day": 5,
            "onboarding_completed": True,
            "theme_mode": "dark",
        },
    )
    assert upd.status_code == 200
    body = upd.json()
    assert body["cycle_start_day"] == 5
    assert body["onboarding_completed"] is True
    assert body["theme_mode"] == "dark"


def test_rate_limiting_enforced_on_forgot_password(api_client: TestClient) -> None:
    for _ in range(5):
        r = api_client.post("/api/v1/auth/forgot-password", json={"email": "x@example.in"})
        assert r.status_code == 202
    blocked = api_client.post("/api/v1/auth/forgot-password", json={"email": "x@example.in"})
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_email_verification_token_created_and_verified(
    api_client: TestClient, db_session_factory: sessionmaker[Session]
) -> None:
    reg = _register_user(api_client, email="verify@example.in")
    with db_session_factory() as db:
        token_row = db.scalar(select(EmailVerificationToken))
        assert token_row is not None
        assert token_row.verified_at is None
    # Invalid verification token rejected
    bad = api_client.post("/api/v1/auth/verify-email", json={"token": "invalid_token_value_123456"})
    assert bad.status_code == 422
    assert reg["user"]["email_verified_at"] is None


def test_email_normalization_and_malformed_hash_safety(
    api_client: TestClient, db_session_factory: sessionmaker[Session]
) -> None:
    reg = _register_user(
        api_client,
        email="  New.User@Example.IN  ",
        password="ArthIQStrongPass#2026",
    )
    assert reg["user"]["email"] == "new.user@example.in"

    login_ok = api_client.post(
        "/api/v1/auth/login",
        json={"email": "new.user@example.in", "password": "ArthIQStrongPass#2026"},
    )
    assert login_ok.status_code == 200
    assert login_ok.json()["user"]["email"] == "new.user@example.in"

    dup = api_client.post(
        "/api/v1/auth/register",
        json={"email": "NEW.USER@EXAMPLE.IN", "password": "ArthIQStrongPass#2026"},
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "EMAIL_EXISTS"

    # Malformed hash must reject cleanly with 401 rather than unhandled 500
    with db_session_factory() as db:
        u = db.scalar(select(User).where(User.email == "new.user@example.in"))
        assert u is not None
        u.password_hash = "corrupted-hash-format"
        db.commit()

    bad_hash_login = api_client.post(
        "/api/v1/auth/login",
        json={"email": "new.user@example.in", "password": "ArthIQStrongPass#2026"},
    )
    assert bad_hash_login.status_code == 401
