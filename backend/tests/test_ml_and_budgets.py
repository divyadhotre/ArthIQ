"""PostgreSQL integration tests for ML endpoints, Budget CRUD, and optimistic concurrency."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient


def _register_and_auth(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "ArthIQStrongPass#2026",
            "full_name": "ML Tester",
            "persona_type": "salaried",
            "timezone": "Asia/Kolkata",
        },
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_budgets_crud_transfer_exclusion_and_overrun_prediction(api_client: TestClient) -> None:
    client = api_client
    user_a = _register_and_auth(client, f"budget_a_{uuid.uuid4().hex[:8]}@arthiq.in")
    user_b = _register_and_auth(client, f"budget_b_{uuid.uuid4().hex[:8]}@arthiq.in")

    # Fetch dining category + create two accounts
    cats = client.get("/api/v1/transactions/categories", headers=user_a).json()
    dining = next(c for c in cats if c["slug"] == "dining-delivery")

    acct_bank = client.post(
        "/api/v1/accounts",
        headers=user_a,
        json={"name": "Salary Bank", "account_type_code": "savings", "opening_balance": "50000.00"},
    ).json()
    acct_wallet = client.post(
        "/api/v1/accounts",
        headers=user_a,
        json={"name": "Cash Wallet", "account_type_code": "cash", "opening_balance": "0.00"},
    ).json()

    # Create dining budget ₹2,000
    budget = client.post(
        "/api/v1/budgets",
        headers=user_a,
        json={
            "name": "Dining Monthly Cap",
            "limit_amount": "2000.00",
            "period_type": "monthly",
            "alert_threshold_pct": 70,
            "category_ids": [dining["id"]],
        },
    )
    assert budget.status_code == 201, budget.text
    budget_id = budget.json()["id"]

    now_iso = datetime.now(UTC).isoformat()
    # Expense 1800 in dining + Refund 200 + Internal transfer 10000 -> spent must equal 1600.0000
    assert (
        client.post(
            "/api/v1/transactions",
            headers=user_a,
            json={
                "account_id": acct_bank["id"],
                "amount": "1800.00",
                "transaction_type": "expense",
                "category_id": dining["id"],
                "description": "Swiggy group dinner",
                "merchant_name": "Swiggy",
                "transaction_date": now_iso,
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/transactions",
            headers=user_a,
            json={
                "account_id": acct_bank["id"],
                "amount": "200.00",
                "transaction_type": "refund",
                "category_id": dining["id"],
                "description": "Swiggy missing item refund",
                "transaction_date": now_iso,
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/transactions",
            headers=user_a,
            json={
                "account_id": acct_bank["id"],
                "counterparty_account_id": acct_wallet["id"],
                "amount": "10000.00",
                "transaction_type": "transfer",
                "description": "Self transfer sweep",
                "transaction_date": now_iso,
            },
        ).status_code
        == 201
    )

    fetched = client.get(f"/api/v1/budgets/{budget_id}", headers=user_a)
    assert fetched.status_code == 200
    data = fetched.json()
    assert Decimal(data["spent_amount"]) == Decimal("1600.0000")
    assert Decimal(data["remaining_amount"]) == Decimal("400.0000")
    assert data["is_alert_triggered"] is True
    assert data["is_exceeded"] is False

    # Cross-user IDOR denied cleanly
    assert client.get(f"/api/v1/budgets/{budget_id}", headers=user_b).status_code == 404

    # Budget overrun prediction separates actual vs predicted
    overruns = client.get("/api/v1/ml/budget-overrun", headers=user_a)
    assert overruns.status_code == 200
    ov_item = overruns.json()["items"][0]
    assert Decimal(ov_item["actual_spent_to_date"]) == Decimal("1600.00")
    assert ov_item["risk_level"] in {"on_track", "watch", "high_risk", "exceeded"}


def test_optimistic_concurrency_conflict_on_transaction_update(api_client: TestClient) -> None:
    client = api_client
    headers = _register_and_auth(client, f"sync_{uuid.uuid4().hex[:8]}@arthiq.in")
    acct = client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Primary", "account_type_code": "savings", "opening_balance": "1000.00"},
    ).json()

    created = client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acct["id"],
            "amount": "250.00",
            "transaction_type": "expense",
            "description": "Coffee stop",
            "transaction_date": datetime.now(UTC).isoformat(),
        },
    ).json()["transaction"]

    stale_ts = created["updated_at"]
    # First update succeeds with matching expected_updated_at
    ok_resp = client.patch(
        f"/api/v1/transactions/{created['id']}",
        headers=headers,
        json={"description": "Coffee stop updated", "expected_updated_at": stale_ts},
    )
    assert ok_resp.status_code == 200, ok_resp.text

    # Second concurrent offline update with stale timestamp must return 409 Conflict
    conflict_resp = client.patch(
        f"/api/v1/transactions/{created['id']}",
        headers=headers,
        json={"description": "Offline conflicting edit", "expected_updated_at": stale_ts},
    )
    assert conflict_resp.status_code == 409
    assert conflict_resp.json()["error"]["code"] == "CONFLICT_STALE_UPDATE"

    # Backward-compatible update omitting expected_updated_at still succeeds
    compat_resp = client.patch(
        f"/api/v1/transactions/{created['id']}",
        headers=headers,
        json={"notes": "Resolved manually"},
    )
    assert compat_resp.status_code == 200


def test_ml_endpoints_categorize_feedback_merchant_recurring_anomalies_forecast_insights(
    api_client: TestClient,
) -> None:
    client = api_client
    user_a = _register_and_auth(client, f"ml_a_{uuid.uuid4().hex[:8]}@arthiq.in")
    user_b = _register_and_auth(client, f"ml_b_{uuid.uuid4().hex[:8]}@arthiq.in")

    status_resp = client.get("/api/v1/ml/status", headers=user_a)
    assert status_resp.status_code == 200
    assert status_resp.json()["active_model_name"] == "transaction_categorizer"

    # Categorization & unknown check
    cat_resp = client.post(
        "/api/v1/ml/categorize",
        headers=user_a,
        json={
            "items": [
                {
                    "client_ref": "c1",
                    "description": "UPI/DR/123456/SWGY ORDER",
                    "transaction_type": "expense",
                    "amount": "350.00",
                },
                {
                    "client_ref": "c2",
                    "description": "REF 998877",
                    "transaction_type": "expense",
                    "amount": "120.00",
                },
            ]
        },
    )
    assert cat_resp.status_code == 200
    preds = cat_resp.json()["predictions"]
    assert preds[0]["predicted_category_slug"] == "dining-delivery"
    assert preds[1]["is_unknown"] is True

    # Feedback creates user-specific rule without affecting user_b
    cats = client.get("/api/v1/transactions/categories", headers=user_a).json()
    subs_cat = next(c for c in cats if c["slug"] == "subscriptions-digital")
    fb_resp = client.post(
        "/api/v1/ml/feedback/category",
        headers=user_a,
        json={
            "description": "CLOUDFLARE WORKERS PRO",
            "corrected_category_id": subs_cat["id"],
            "create_rule": True,
            "rule_pattern": "cloudflare workers",
        },
    )
    assert fb_resp.status_code == 200
    assert fb_resp.json()["rule_created"] is True

    recheck = client.post(
        "/api/v1/ml/categorize",
        headers=user_a,
        json={"items": [{"description": "CLOUDFLARE WORKERS MONTHLY INVOICE", "amount": "450.00"}]},
    ).json()["predictions"][0]
    assert recheck["predicted_category_slug"] == "subscriptions-digital"
    assert recheck["source"] == "user_rule_memory"

    # Merchant resolver
    m_res = client.post(
        "/api/v1/ml/merchants/resolve",
        headers=user_a,
        json={"raw_text": "UPI/DR/554433/BLKT ORDER@YBL"},
    )
    assert m_res.status_code == 200
    assert m_res.json()["canonical_name"] == "Blinkit"

    # Seed recurring + anomaly + historical data in user_a ledger
    acct = client.post(
        "/api/v1/accounts",
        headers=user_a,
        json={
            "name": "HDFC Savings",
            "account_type_code": "savings",
            "opening_balance": "100000.00",
        },
    ).json()
    base_dt = datetime.now(UTC)
    for idx in range(3):
        client.post(
            "/api/v1/transactions",
            headers=user_a,
            json={
                "account_id": acct["id"],
                "amount": "15000.00",
                "transaction_type": "expense",
                "description": "PG MONTHLY RENT TRANSFER",
                "merchant_name": "PG Hostel Rent",
                "transaction_date": (base_dt - timedelta(days=30 * (2 - idx))).isoformat(),
            },
        )
    for d in range(16):
        client.post(
            "/api/v1/transactions",
            headers=user_a,
            json={
                "account_id": acct["id"],
                "amount": "250.00",
                "transaction_type": "expense",
                "description": "Swiggy lunch",
                "merchant_name": "Swiggy",
                "transaction_date": (base_dt - timedelta(days=d + 1)).isoformat(),
            },
        )
    # Outlier spike
    client.post(
        "/api/v1/transactions",
        headers=user_a,
        json={
            "account_id": acct["id"],
            "amount": "45000.00",
            "transaction_type": "expense",
            "description": "Croma Laptop Emergency",
            "merchant_name": "Croma",
            "transaction_date": (base_dt - timedelta(hours=2)).isoformat(),
        },
    )

    rec_resp = client.get("/api/v1/ml/recurring", headers=user_a)
    assert rec_resp.status_code == 200
    assert rec_resp.json()["total"] >= 1
    pattern_id = rec_resp.json()["items"][0]["id"]

    # Confirm recurring + verify user_b cannot touch it
    assert (
        client.post(
            f"/api/v1/ml/recurring/{pattern_id}/confirm",
            headers=user_b,
            json={"status": "confirmed"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/ml/recurring/{pattern_id}/confirm",
            headers=user_a,
            json={"status": "confirmed"},
        ).status_code
        == 200
    )

    anom_resp = client.get("/api/v1/ml/anomalies", headers=user_a)
    assert anom_resp.status_code == 200
    assert len(anom_resp.json()["items"]) >= 1
    anom_id = anom_resp.json()["items"][0]["id"]
    assert (
        client.post(
            f"/api/v1/ml/anomalies/{anom_id}/resolve",
            headers=user_b,
            json={"resolution_status": "dismissed"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/ml/anomalies/{anom_id}/resolve",
            headers=user_a,
            json={"resolution_status": "confirmed_unusual"},
        ).status_code
        == 200
    )

    forecast_resp = client.get("/api/v1/ml/forecast?horizon_days=30", headers=user_a)
    assert forecast_resp.status_code == 200
    assert forecast_resp.json()["data_sufficiency"] in {"limited_baseline", "sufficient"}
    assert len(forecast_resp.json()["daily_points"]) == 30

    insights_resp = client.get("/api/v1/ml/insights", headers=user_a)
    assert insights_resp.status_code == 200
    assert Decimal(insights_resp.json()["current_30d_expense"]) > Decimal("0.00")
