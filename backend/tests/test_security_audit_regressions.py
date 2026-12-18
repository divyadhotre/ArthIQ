"""Regression tests for verified Phase F security audit fixes."""

from __future__ import annotations

import uuid
from unittest.mock import MagicMock

import pytest
from app.api.deps import _default_rate_limiter, get_client_ip
from app.core.config import Settings
from app.core.exceptions import RateLimitExceededError
from app.core.rate_limit import RateLimitRule, RedisSlidingWindowRateLimiter
from app.main import create_app
from fastapi.testclient import TestClient


def test_xff_spoofing_does_not_bypass_rate_limit(api_client: TestClient) -> None:
    _default_rate_limiter.reset()
    state_limiter = getattr(api_client.app.state, "rate_limiter", None)
    if state_limiter is not None and hasattr(state_limiter, "reset"):
        state_limiter.reset()

    # Rotate X-Forwarded-For across 5 allowed calls + 6th call from untrusted peer IP
    for idx in range(5):
        resp = api_client.post(
            "/api/v1/auth/forgot-password",
            headers={"X-Forwarded-For": f"198.51.100.{idx + 1}"},
            json={"email": "probe@arthiq.in"},
        )
        assert resp.status_code == 202

    blocked = api_client.post(
        "/api/v1/auth/forgot-password",
        headers={"X-Forwarded-For": "198.51.100.99"},
        json={"email": "probe@arthiq.in"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


def test_get_client_ip_only_trusts_configured_proxy() -> None:
    req = MagicMock()
    req.client.host = "10.1.2.3"
    req.headers = {"X-Forwarded-For": "203.0.113.5, 10.1.2.3"}

    untrusted_settings = Settings(
        app_env="test",
        jwt_secret_key="test_secret_key_for_ci_only_at_least_32_characters",
        trusted_proxy_ips="",
    )
    assert get_client_ip(req, untrusted_settings) == "10.1.2.3"

    trusted_settings = Settings(
        app_env="test",
        jwt_secret_key="test_secret_key_for_ci_only_at_least_32_characters",
        trusted_proxy_ips="10.1.2.3",
    )
    assert get_client_ip(req, trusted_settings) == "203.0.113.5"


def test_security_headers_and_request_id_sanitization(api_client: TestClient) -> None:
    bad_req_id = "bad id with spaces; injected=true"
    resp = api_client.get("/api/v1/health", headers={"X-Request-ID": bad_req_id})
    assert resp.status_code == 200
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert resp.headers["Cache-Control"] == "no-store"
    # Invalid request ID rejected and replaced with clean UUID4
    assert resp.headers["X-Request-ID"] != bad_req_id
    uuid.UUID(resp.headers["X-Request-ID"])


def test_production_rejects_wildcard_cors_origins() -> None:
    with pytest.raises(ValueError, match="wildcard"):
        Settings(
            app_env="production",
            app_debug=False,
            jwt_secret_key="real_prod_secret_key_at_least_32_characters_long",
            database_url="postgresql+psycopg://arthiq:StrongProdPass99@db:5432/arthiq_prod",
            cors_origins="https://app.arthiq.in,*",
        )


def test_private_document_download_enforces_sandbox_csp_and_isolation(
    api_client: TestClient,
) -> None:
    reg_a = api_client.post(
        "/api/v1/auth/register",
        json={"email": "doc_owner@arthiq.in", "password": "StrongPassword#2026"},
    )
    headers_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}
    reg_b = api_client.post(
        "/api/v1/auth/register",
        json={"email": "doc_other@arthiq.in", "password": "StrongPassword#2026"},
    )
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    acct = api_client.post(
        "/api/v1/accounts",
        headers=headers_a,
        json={"name": "Sec Savings", "account_type_code": "savings", "opening_balance": "1000.00"},
    ).json()

    csv_bytes = b"date,description,amount,type\n2026-12-01,Test Coffee,120.00,expense\n"
    imp = api_client.post(
        "/api/v1/imports/csv",
        headers=headers_a,
        data={"account_id": acct["id"]},
        files={"file": ("../weird;name.csv", csv_bytes, "text/csv")},
    )
    assert imp.status_code == 201, imp.text
    doc_id = imp.json()["import_job"]["document_id"]

    # Owner gets hardened attachment headers
    dl = api_client.get(f"/api/v1/imports/documents/{doc_id}", headers=headers_a)
    assert dl.status_code == 200
    assert dl.headers["X-Content-Type-Options"] == "nosniff"
    assert dl.headers["Content-Security-Policy"] == "default-src 'none'; sandbox"
    assert dl.headers["Cache-Control"] == "no-store"
    assert "weird_name.csv" in dl.headers["Content-Disposition"]

    # Cross-user download rejected cleanly with 404
    assert (
        api_client.get(f"/api/v1/imports/documents/{doc_id}", headers=headers_b).status_code == 404
    )


def test_unhandled_exception_does_not_leak_internal_details() -> None:
    settings = Settings(
        app_env="test",
        app_debug=False,
        jwt_secret_key="test_secret_key_for_ci_only_at_least_32_characters",
    )
    app = create_app(settings=settings)

    @app.get("/api/v1/_test_crash")
    def _crash() -> None:
        raise RuntimeError("sensitive internal db connection string leaked")

    with TestClient(app, raise_server_exceptions=False) as tc:
        resp = tc.get("/api/v1/_test_crash")
        assert resp.status_code == 500
        body = resp.json()
        assert body["error"]["code"] == "INTERNAL_ERROR"
        assert "sensitive internal db connection" not in resp.text


def test_redis_rate_limiter_enforces_quota_and_falls_back_on_outage() -> None:
    limiter = RedisSlidingWindowRateLimiter("redis://127.0.0.1:6399/0", socket_timeout=0.05)
    rule = RateLimitRule(max_requests=2, window_seconds=60)

    # Simulate Redis pipeline returning count >= max_requests
    fake_pipe = MagicMock()
    fake_pipe.execute.return_value = (1, 2)
    limiter._client = MagicMock()
    limiter._client.pipeline.return_value = fake_pipe

    with pytest.raises(RateLimitExceededError):
        limiter.check_and_consume("auth:127.0.0.1", rule)

    # Simulate Redis outage -> falls back safely to in-memory SlidingWindowRateLimiter
    limiter._client.pipeline.side_effect = ConnectionError("Redis offline")
    limiter.check_and_consume("fallback:127.0.0.1", rule)
    limiter.check_and_consume("fallback:127.0.0.1", rule)
    with pytest.raises(RateLimitExceededError):
        limiter.check_and_consume("fallback:127.0.0.1", rule)
