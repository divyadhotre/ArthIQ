"""Tests for versioned health, readiness, error envelope, and OpenAPI schema."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "ArthIQ"
    assert payload["default_currency"] == "INR"
    assert payload["environment"] == "test"
    assert "X-Request-ID" in response.headers


def test_readiness_endpoint_returns_dependency_report(client: TestClient) -> None:
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ready"
    assert "database" in payload["checks"]
    assert "redis" in payload["checks"]


def test_request_id_echoed_in_response_header(client: TestClient) -> None:
    response = client.get("/api/v1/health", headers={"X-Request-ID": "req-test-123"})
    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req-test-123"


def test_unknown_route_uses_standard_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    payload = response.json()
    assert payload["error"]["code"] == "HTTP_404"
    assert payload["error"]["request_id"] is not None


def test_openapi_schema_served_under_api_v1(client: TestClient) -> None:
    response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert schema["info"]["title"] == "ArthIQ API"
    assert "/api/v1/health" in schema["paths"]
