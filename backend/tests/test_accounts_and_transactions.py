"""Account CRUD, ledger, transfers, refunds, reversals, timezones, pagination & IDOR tests."""

from __future__ import annotations

from fastapi.testclient import TestClient


def _auth_headers(api_client: TestClient, email: str) -> dict[str, str]:
    resp = api_client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword#2026"},
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_account_types_opening_balance_and_archival(api_client: TestClient) -> None:
    headers = _auth_headers(api_client, "accounts@example.in")

    savings = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={
            "name": "HDFC Savings",
            "account_type_code": "savings",
            "opening_balance": "25000.50",
            "opening_balance_date": "2026-12-01",
            "masked_number": "4812",
        },
    )
    assert savings.status_code == 201, savings.text
    s_data = savings.json()
    assert s_data["balances"]["ledger_balance"] == "25000.5000"
    assert s_data["balances"]["available_balance"] == "25000.5000"

    # Custom user-defined account type
    custom = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={
            "name": "Campus Mess Card",
            "account_type_code": "mess_prepaid",
            "custom_account_type_label": "Campus Mess Prepaid",
            "opening_balance": "3000.00",
        },
    )
    assert custom.status_code == 201
    assert custom.json()["account_type_code"] == "mess_prepaid"

    # Credit card liability with negative opening balance + credit limit
    card = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={
            "name": "Axis Card",
            "account_type_code": "credit_card",
            "opening_balance": "-4500.00",
            "credit_limit": "50000.00",
        },
    )
    assert card.status_code == 201
    assert card.json()["balances"]["ledger_balance"] == "-4500.0000"
    assert card.json()["balances"]["available_balance"] == "45500.0000"

    # Archive account safely and block new transactions on archived account
    archived = api_client.delete(f"/api/v1/accounts/{custom.json()['id']}", headers=headers)
    assert archived.status_code == 200
    assert archived.json()["is_archived"] is True

    blocked_tx = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": custom.json()["id"],
            "amount": "100.00",
            "currency": "INR",
            "transaction_type": "expense",
            "description": "Snack",
            "transaction_date": "2026-12-10T10:00:00+05:30",
        },
    )
    assert blocked_tx.status_code == 422


def test_transfers_refunds_reversals_idempotency_and_voiding(api_client: TestClient) -> None:
    headers = _auth_headers(api_client, "ledger@example.in")

    acc_a = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Salary Bank", "account_type_code": "bank", "opening_balance": "50000.00"},
    ).json()
    acc_b = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "UPI Wallet", "account_type_code": "wallet", "opening_balance": "1000.00"},
    ).json()

    # Income
    inc = api_client.post(
        "/api/v1/transactions",
        headers={**headers, "Idempotency-Key": "inc-dec-1"},
        json={
            "account_id": acc_a["id"],
            "amount": "40000.00",
            "currency": "INR",
            "transaction_type": "income",
            "description": "Monthly Salary",
            "transaction_date": "2026-12-01T09:00:00+05:30",
        },
    )
    assert inc.status_code == 201

    # Duplicate Idempotency-Key returns same record without double-posting
    inc_dup = api_client.post(
        "/api/v1/transactions",
        headers={**headers, "Idempotency-Key": "inc-dec-1"},
        json={
            "account_id": acc_a["id"],
            "amount": "40000.00",
            "currency": "INR",
            "transaction_type": "income",
            "description": "Monthly Salary",
            "transaction_date": "2026-12-01T09:00:00+05:30",
        },
    )
    assert inc_dup.status_code == 201
    assert inc_dup.json()["transaction"]["id"] == inc.json()["transaction"]["id"]

    # Two-leg internal transfer + idempotency check returning both legs
    xfer = api_client.post(
        "/api/v1/transactions",
        headers={**headers, "Idempotency-Key": "xfer-1"},
        json={
            "account_id": acc_a["id"],
            "counterparty_account_id": acc_b["id"],
            "amount": "12000.00",
            "currency": "INR",
            "transaction_type": "transfer",
            "description": "Sweep to UPI wallet",
            "transaction_date": "2026-12-05T12:00:00+05:30",
        },
    )
    assert xfer.status_code == 201
    assert xfer.json()["paired_transaction"] is not None
    xfer_retry = api_client.post(
        "/api/v1/transactions",
        headers={**headers, "Idempotency-Key": "xfer-1"},
        json={
            "account_id": acc_a["id"],
            "counterparty_account_id": acc_b["id"],
            "amount": "12000.00",
            "currency": "INR",
            "transaction_type": "transfer",
            "description": "Sweep to UPI wallet",
            "transaction_date": "2026-12-05T12:00:00+05:30",
        },
    )
    assert xfer_retry.json()["paired_transaction"]["id"] == xfer.json()["paired_transaction"]["id"]

    # Expense + partial refund + over-refund rejection
    exp = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acc_b["id"],
            "amount": "2000.00",
            "currency": "INR",
            "transaction_type": "expense",
            "merchant_name": "Swiggy",
            "description": "Dinner order",
            "transaction_date": "2026-12-06T21:30:00+05:30",
        },
    )
    assert exp.status_code == 201
    exp_id = exp.json()["transaction"]["id"]

    refund = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acc_b["id"],
            "amount": "500.00",
            "currency": "INR",
            "transaction_type": "refund",
            "linked_transaction_id": exp_id,
            "description": "Missing item refund",
            "transaction_date": "2026-12-07T10:00:00+05:30",
        },
    )
    assert refund.status_code == 201

    over_refund = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acc_b["id"],
            "amount": "1600.00",
            "currency": "INR",
            "transaction_type": "refund",
            "linked_transaction_id": exp_id,
            "description": "Over refund attempt",
            "transaction_date": "2026-12-07T11:00:00+05:30",
        },
    )
    assert over_refund.status_code == 422
    assert over_refund.json()["error"]["code"] == "REFUND_EXCEEDS_ORIGINAL"

    # Summary checks: transfers excluded from income & expense; refund nets expense
    summary = api_client.get("/api/v1/transactions/summary", headers=headers).json()
    assert summary["gross_income"] == "40000.0000"
    assert summary["gross_expense"] == "2000.0000"
    assert summary["total_refunds"] == "500.0000"
    assert summary["net_expense"] == "1500.0000"
    assert summary["internal_transfer_volume"] == "12000.0000"
    assert summary["net_cash_flow"] == "38500.0000"

    # Reversal flips direction cleanly
    rev = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acc_b["id"],
            "amount": "2000.00",
            "currency": "INR",
            "transaction_type": "reversal",
            "linked_transaction_id": exp_id,
            "description": "Chargeback reversal",
            "transaction_date": "2026-12-08T09:00:00+05:30",
        },
    )
    assert rev.status_code == 201
    assert rev.json()["transaction"]["direction"] == "credit"

    # Update metadata & verify history
    upd = api_client.patch(
        f"/api/v1/transactions/{exp_id}",
        headers=headers,
        json={"description": "Dinner order updated", "reason": "Clarified note"},
    )
    assert upd.status_code == 200
    hist = api_client.get(f"/api/v1/transactions/{exp_id}/history", headers=headers).json()
    assert len(hist) == 2

    # Voiding one transfer leg voids both legs atomically
    xfer_id = xfer.json()["transaction"]["id"]
    paired_id = xfer.json()["paired_transaction"]["id"]
    voided = api_client.delete(f"/api/v1/transactions/{xfer_id}?reason=Mistake", headers=headers)
    assert voided.status_code == 200
    assert voided.json()["status"] == "voided"
    assert (
        api_client.get(f"/api/v1/transactions/{paired_id}", headers=headers).json()["status"]
        == "voided"
    )


def test_timezones_pagination_filtering_search_and_float_rejection(api_client: TestClient) -> None:
    headers = _auth_headers(api_client, "query@example.in")
    acct = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Main Cash", "account_type_code": "cash", "opening_balance": "10000.00"},
    ).json()

    # Binary float JSON number must be rejected by ExactMoney validator
    float_resp = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acct["id"],
            "amount": 125.75,
            "currency": "INR",
            "transaction_type": "expense",
            "description": "Float attempt",
            "transaction_date": "2026-12-10T10:00:00Z",
        },
    )
    assert float_resp.status_code == 422

    # IST (+05:30) 2026-12-10T01:00:00+05:30 == 2026-12-09T19:30:00Z
    for idx, (amt, dt) in enumerate(
        [
            ("100.00", "2026-12-10T01:00:00+05:30"),
            ("250.00", "2026-12-11T10:00:00+05:30"),
            ("500.00", "2026-12-12T10:00:00+05:30"),
        ]
    ):
        r = api_client.post(
            "/api/v1/transactions",
            headers=headers,
            json={
                "account_id": acct["id"],
                "amount": amt,
                "currency": "INR",
                "transaction_type": "expense",
                "merchant_name": f"Vendor {idx}",
                "description": f"Coffee item {idx}",
                "transaction_date": dt,
            },
        )
        assert r.status_code == 201

    page1 = api_client.get(
        "/api/v1/transactions?transaction_type=expense&sort_by=amount&sort_order=asc&limit=2&offset=0",
        headers=headers,
    ).json()
    assert page1["total"] == 3
    assert [i["amount"] for i in page1["items"]] == ["100.0000", "250.0000"]

    page2 = api_client.get(
        "/api/v1/transactions?transaction_type=expense&sort_by=amount&sort_order=asc&limit=2&offset=2",
        headers=headers,
    ).json()
    assert [i["amount"] for i in page2["items"]] == ["500.0000"]

    # UTC date window check matching 2026-12-09T19:30:00Z
    tz_filtered = api_client.get(
        "/api/v1/transactions?date_from=2026-12-09T19:00:00Z&date_to=2026-12-09T20:00:00Z",
        headers=headers,
    ).json()
    assert tz_filtered["total"] == 1
    assert tz_filtered["items"][0]["amount"] == "100.0000"

    searched = api_client.get("/api/v1/transactions/search?q=Coffee", headers=headers).json()
    assert searched["total"] == 3


def test_cross_user_isolation_and_idor_blocked(api_client: TestClient) -> None:
    headers_a = _auth_headers(api_client, "alice@example.in")
    headers_b = _auth_headers(api_client, "bob@example.in")

    acct_a = api_client.post(
        "/api/v1/accounts",
        headers=headers_a,
        json={"name": "Alice Vault", "account_type_code": "savings", "opening_balance": "90000.00"},
    ).json()
    tx_a = api_client.post(
        "/api/v1/transactions",
        headers=headers_a,
        json={
            "account_id": acct_a["id"],
            "amount": "1500.00",
            "currency": "INR",
            "transaction_type": "expense",
            "description": "Alice private spend",
            "transaction_date": "2026-12-10T10:00:00Z",
        },
    ).json()["transaction"]

    # User B cannot read, modify, or archive User A's account
    assert api_client.get(f"/api/v1/accounts/{acct_a['id']}", headers=headers_b).status_code == 404
    assert (
        api_client.patch(
            f"/api/v1/accounts/{acct_a['id']}",
            headers=headers_b,
            json={"name": "Hacked"},
        ).status_code
        == 404
    )
    assert (
        api_client.delete(f"/api/v1/accounts/{acct_a['id']}", headers=headers_b).status_code == 404
    )

    # User B cannot post a transaction against User A's account
    assert (
        api_client.post(
            "/api/v1/transactions",
            headers=headers_b,
            json={
                "account_id": acct_a["id"],
                "amount": "50.00",
                "currency": "INR",
                "transaction_type": "expense",
                "description": "IDOR write",
                "transaction_date": "2026-12-10T10:00:00Z",
            },
        ).status_code
        == 404
    )

    # User B cannot read, update, void, or inspect history of User A's transaction
    assert (
        api_client.get(f"/api/v1/transactions/{tx_a['id']}", headers=headers_b).status_code == 404
    )
    assert (
        api_client.patch(
            f"/api/v1/transactions/{tx_a['id']}",
            headers=headers_b,
            json={"description": "IDOR patch"},
        ).status_code
        == 404
    )
    assert (
        api_client.delete(f"/api/v1/transactions/{tx_a['id']}", headers=headers_b).status_code
        == 404
    )
    assert (
        api_client.get(f"/api/v1/transactions/{tx_a['id']}/history", headers=headers_b).status_code
        == 404
    )

    # User B summary and list remain strictly isolated
    assert api_client.get("/api/v1/transactions", headers=headers_b).json()["total"] == 0
    assert (
        api_client.get("/api/v1/transactions/summary", headers=headers_b).json()[
            "transaction_count"
        ]
        == 0
    )


def test_categories_listing_custom_creation_and_correction_feedback(
    api_client: TestClient,
) -> None:
    headers = _auth_headers(api_client, "cats@example.in")
    cats = api_client.get("/api/v1/transactions/categories", headers=headers)
    assert cats.status_code == 200
    cat_list = cats.json()
    assert any(c["slug"] == "dining-delivery" for c in cat_list)

    dining = next(c for c in cat_list if c["slug"] == "dining-delivery")
    custom = api_client.post(
        "/api/v1/transactions/categories",
        headers=headers,
        json={"name": "Hostel Laundry", "kind": "expense"},
    )
    assert custom.status_code == 201
    custom_id = custom.json()["id"]

    acct = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Cash", "account_type_code": "cash", "opening_balance": "5000.00"},
    ).json()

    tx = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acct["id"],
            "amount": "150.00",
            "currency": "INR",
            "transaction_type": "expense",
            "category_id": dining["id"],
            "description": "Laundry wash",
            "transaction_date": "2026-12-12T10:00:00+05:30",
        },
    ).json()["transaction"]

    reassigned = api_client.patch(
        f"/api/v1/transactions/{tx['id']}",
        headers=headers,
        json={"category_id": custom_id, "reason": "Reclassified to Hostel Laundry"},
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["category_id"] == custom_id
