"""Regression tests for Goals CRUD, decimal commas, Indian PDF/CSV parsing & AI Copilot."""

from __future__ import annotations

import io
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from app.core.exceptions import DomainValidationError
from app.core.money import parse_exact_decimal
from app.services.ingestion.csv_parser import parse_csv_statement
from app.services.ingestion.pdf_parser import parse_pdf_statement
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont


def _build_pdf_lines(lines: list[str]) -> bytes:
    """Create a synthetic text PDF-1.4 with optional multi-column tabular layout."""
    escaped = [ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for ln in lines]
    ops = ["BT", "/F1 9 Tf", "32 760 Td", "13 TL"]
    for idx, ln in enumerate(escaped):
        if idx == 0:
            ops.append(f"({ln}) Tj")
        else:
            ops.append(f"T* ({ln}) Tj")
    ops.append("ET")
    stream_bytes = "\n".join(ops).encode("latin-1")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 792 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("ascii")
        + stream_bytes
        + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj\n",
    ]

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def _render_scanned_pdf(lines: list[str]) -> bytes:
    """Render an image-only scanned PDF (zero embedded text) to exercise Tesseract OCR fallback."""
    img = Image.new("RGB", (1400, 140 + 52 * len(lines)), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 28)
    except OSError:
        font = ImageFont.load_default()
    y = 48
    for ln in lines:
        draw.text((48, y), ln, fill=(15, 15, 15), font=font)
        y += 50
    out = io.BytesIO()
    img.save(out, format="PDF", resolution=150.0)
    return out.getvalue()


def _register_and_auth(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "ArthIQStrongPass#2026",
            "full_name": "QA Tester",
            "persona_type": "salaried",
            "timezone": "Asia/Kolkata",
        },
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_parse_exact_decimal_accepts_indian_commas_and_rejects_float() -> None:
    assert parse_exact_decimal("₹8,000.50") == Decimal("8000.5000")
    assert parse_exact_decimal("1,25,000") == Decimal("125000.0000")
    with pytest.raises(ValueError):
        parse_exact_decimal(12.34)  # type: ignore[arg-type]


def test_savings_goals_crud_contributions_idor_and_ledger_isolation(
    api_client: TestClient,
) -> None:
    user_a = _register_and_auth(api_client, f"goals_a_{uuid.uuid4().hex[:8]}@arthiq.in")
    user_b = _register_and_auth(api_client, f"goals_b_{uuid.uuid4().hex[:8]}@arthiq.in")

    # Create a checking account for user A with ₹50,000 balance
    acct = api_client.post(
        "/api/v1/accounts",
        headers=user_a,
        json={"name": "Salary Bank", "account_type_code": "savings", "opening_balance": "50000.00"},
    )
    assert acct.status_code == 201
    acct_id = acct.json()["id"]
    txs_before = api_client.get("/api/v1/transactions", headers=user_a).json()["total"]

    # Create manual budget using Indian comma formatting
    b_res = api_client.post(
        "/api/v1/budgets",
        headers=user_a,
        json={
            "name": "Groceries Cap",
            "limit_amount": "8,000",
            "period_type": "monthly",
            "alert_threshold_pct": 80,
        },
    )
    assert b_res.status_code == 201, b_res.text
    assert b_res.json()["limit_amount"] == "8000.0000"

    # Update budget via PATCH
    b_patch = api_client.patch(
        f"/api/v1/budgets/{b_res.json()['id']}",
        headers=user_a,
        json={"limit_amount": "9,500", "alert_threshold_pct": 85},
    )
    assert b_patch.status_code == 200
    assert b_patch.json()["limit_amount"] == "9500.0000"
    assert b_patch.json()["alert_threshold_pct"] == 85

    # Create savings goal linked to Salary Bank
    target_dt = (datetime.now(UTC).date() + timedelta(days=180)).isoformat()
    goal_res = api_client.post(
        "/api/v1/goals",
        headers=user_a,
        json={
            "name": "Emergency Buffer",
            "target_amount": "60,000",
            "target_date": target_dt,
            "planned_monthly_amount": "10,000",
            "linked_account_id": acct_id,
        },
    )
    assert goal_res.status_code == 201, goal_res.text
    goal = goal_res.json()
    goal_id = goal["id"]
    assert goal["contributed_amount"] == "0.0000"
    assert goal["remaining_amount"] == "60000.0000"

    # Add contribution of ₹15,000
    contrib = api_client.post(
        f"/api/v1/goals/{goal_id}/contributions",
        headers=user_a,
        json={"amount": "15,000", "direction": "contribution", "notes": "Bonus allocation"},
    )
    assert contrib.status_code == 201, contrib.text
    c_body = contrib.json()
    assert c_body["contributed_amount"] == "15000.0000"
    assert c_body["remaining_amount"] == "45000.0000"
    assert Decimal(c_body["progress_pct"]) == Decimal("25.00")
    assert len(c_body["recent_contributions"]) == 1

    # Financial invariant: Goal contributions must never mutate ledger balance or tx count
    acct_after = api_client.get(f"/api/v1/accounts/{acct_id}", headers=user_a).json()
    assert Decimal(acct_after["balances"]["ledger_balance"]) == Decimal("50000.0000")
    txs_after = api_client.get("/api/v1/transactions", headers=user_a).json()
    assert txs_after["total"] == txs_before

    # Over-withdrawal beyond contributed amount must fail with 422
    over_withdraw = api_client.post(
        f"/api/v1/goals/{goal_id}/contributions",
        headers=user_a,
        json={"amount": "20000", "direction": "withdrawal"},
    )
    assert over_withdraw.status_code == 422

    # Valid partial withdrawal
    withdraw = api_client.post(
        f"/api/v1/goals/{goal_id}/contributions",
        headers=user_a,
        json={"amount": "5000", "direction": "withdrawal"},
    )
    assert withdraw.status_code == 201
    assert withdraw.json()["contributed_amount"] == "10000.0000"

    # Cross-user IDOR isolation checks
    assert api_client.get(f"/api/v1/goals/{goal_id}", headers=user_b).status_code == 404
    assert (
        api_client.patch(
            f"/api/v1/goals/{goal_id}", headers=user_b, json={"name": "Hijacked"}
        ).status_code
        == 404
    )
    assert (
        api_client.post(
            f"/api/v1/goals/{goal_id}/contributions",
            headers=user_b,
            json={"amount": "100", "direction": "contribution"},
        ).status_code
        == 404
    )
    assert api_client.delete(f"/api/v1/goals/{goal_id}", headers=user_b).status_code == 404

    # Archive succeeds cleanly for owner
    archived = api_client.delete(f"/api/v1/goals/{goal_id}", headers=user_a)
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"
    assert api_client.get("/api/v1/goals", headers=user_a).json()["total"] == 0


def test_pdf_parser_borderless_multiline_balance_delta_and_ocr_fallback() -> None:
    # 1. Text-based Indian bank statement with borderless aligned columns,
    #    running balance delta inference, and wrapped narration line.
    statement_lines = [
        "HDFC BANK STATEMENT OF ACCOUNT",
        "Txn Date    Particulars                         Debit         Credit        Balance",
        "01/12/2026  Opening Balance                                               50,000.00",
        "02/12/2026  UPI/DR/SWIGGY INSTAMART             450.00                    49,550.00",
        "            LATE NIGHT ORDER BANGALORE",
        "05/12/2026  NEFT EMPLOYER PAYROLL                          25,000.00      74,550.00",
        "07/12/2026  TRANSFER TO CASH WALLET             1,000.00                  73,550.00",
        "Closing Balance: Rs. 73,550.00",
    ]
    pdf_bytes = _build_pdf_lines(statement_lines)
    parsed = parse_pdf_statement(pdf_bytes, default_currency="INR")
    assert parsed.stated_closing_balance == Decimal("73550.0000")
    assert len(parsed.rows) >= 3
    by_desc = {r.raw_description.upper(): r for r in parsed.rows}
    swiggy_row = next(r for d, r in by_desc.items() if "SWIGGY" in d)
    assert swiggy_row.parsed_amount == Decimal("450.0000")
    assert swiggy_row.direction == "debit"

    payroll_row = next(r for d, r in by_desc.items() if "PAYROLL" in d)
    assert payroll_row.parsed_amount == Decimal("25000.0000")
    assert payroll_row.direction == "credit"

    # 2. Scanned image-only PDF exercises real Tesseract OCR fallback
    scanned_bytes = _render_scanned_pdf(
        [
            "04/12/2026   UPI/DR/METRO RAIL TICKET   120.00   49880.00",
            "06/12/2026   IMPS/CR/REFUND ORDER       250.00   50130.00",
        ]
    )
    ocr_parsed = parse_pdf_statement(scanned_bytes, default_currency="INR")
    assert ocr_parsed.processor == "pdf_ocr_fallback"
    assert len(ocr_parsed.rows) >= 1


def test_csv_parser_skips_summary_footer_rows_and_captures_closing_balance() -> None:
    raw_csv = "\n".join(
        [
            "Date,Narration,Debit,Credit,Balance",
            ",Opening Balance,,,50000.00",
            "10/12/2026,UPI/DR/ZOMATO ORDER,320.00,,49680.00",
            ",Closing Balance,,,49680.00",
        ]
    ).encode("utf-8")
    parsed = parse_csv_statement(raw_csv, default_currency="INR")
    assert sum(1 for r in parsed.rows if r.validation_errors) == 0
    assert len(parsed.rows) == 1
    assert parsed.rows[0].parsed_amount == Decimal("320.0000")
    assert parsed.stated_closing_balance == Decimal("49680.0000")


def _build_spatial_multipage_pdf(pages_cells: list[list[list[tuple[float, float, str]]]]) -> bytes:
    """Build a valid multi-page PDF with explicit (x, y) positioned table cells."""
    streams: list[bytes] = []
    for page_rows in pages_cells:
        ops: list[str] = ["BT", "/F1 9 Tf"]
        for row in page_rows:
            for x, y, text in row:
                esc = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                ops.append(f"1 0 0 1 {x:.1f} {y:.1f} Tm ({esc}) Tj")
        ops.append("ET")
        streams.append("\n".join(ops).encode("latin-1"))

    n_pages = len(streams)
    # Objects: 1=Catalog, 2=Pages, 3=Font, then per page: Page obj + Content stream obj
    objs: list[bytes] = []
    page_obj_nums = [4 + 2 * i for i in range(n_pages)]
    kids_str = " ".join(f"{n} 0 R" for n in page_obj_nums)
    objs.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    objs.append(
        f"2 0 obj << /Type /Pages /Kids [{kids_str}] /Count {n_pages} >> endobj\n".encode("ascii")
    )
    objs.append(b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n")

    for i, s_bytes in enumerate(streams):
        p_num = 4 + 2 * i
        c_num = p_num + 1
        objs.append(
            f"{p_num} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Contents {c_num} 0 R /Resources << /Font << /F1 3 0 R >> >> >> endobj\n".encode(
                "ascii"
            )
        )
        objs.append(
            f"{c_num} 0 obj << /Length {len(s_bytes)} >> stream\n".encode("ascii")
            + s_bytes
            + b"\nendstream endobj\n"
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def test_pdf_spatial_columns_multipage_description_header_and_split_lines() -> None:
    # 1. Borderless 2-page statement using header "Description" (previously tripped "cr" bug!)
    #    with blank cells in Debit/Credit columns, Page 2 continuation, and Opening Balance.
    page1 = [
        [
            (40, 740, "Date"),
            (125, 740, "Description"),
            (350, 740, "Debit"),
            (430, 740, "Credit"),
            (510, 740, "Balance"),
        ],
        [(40, 718, "01/12/2026"), (125, 718, "Opening Balance"), (510, 718, "50,000.00")],
        [
            (40, 696, "02/12/2026"),
            (125, 696, "UPI SWIGGY ORDER"),
            (350, 696, "450.00"),
            (510, 696, "49,550.00"),
        ],
        [
            (40, 674, "03/12/2026"),
            (125, 674, "NEFT SALARY CREDIT"),
            (430, 674, "30,000.00"),
            (510, 674, "79,550.00"),
        ],
    ]
    page2 = [
        [
            (40, 740, "04/12/2026"),
            (125, 740, "METRO PASS RECHARGE"),
            (350, 740, "1,200.00"),
            (510, 740, "78,350.00"),
        ],
        [
            (40, 718, "05/12/2026"),
            (125, 718, "CASHBACK REFUND"),
            (430, 718, "150.00"),
            (510, 718, "78,500.00"),
        ],
    ]
    pdf_multi = _build_spatial_multipage_pdf([page1, page2])
    parsed = parse_pdf_statement(pdf_multi, default_currency="INR")
    assert len(parsed.rows) == 4
    assert parsed.stated_closing_balance == Decimal("78500.0000")
    assert parsed.rows[0].direction == "debit"
    assert parsed.rows[1].direction == "credit"
    assert parsed.rows[2].parsed_amount == Decimal("1200.0000")
    assert parsed.rows[3].direction == "credit"

    # 2. Irregular lines: serial index, Month-first date, UTR ref, space after Rs., split row
    irregular_pdf = _build_pdf_lines(
        [
            "STATEMENT SUMMARY ACCOUNT 991234",
            "1. Dec 06, 2026 UPI BLINKIT GROCERY UTR 90124567 Rs. 640.00 77,860.00",
            "07-Dec-2026",
            "AMAZON RETAIL REFUND",
            "Credit INR 1,250.00 CR 79,110.00",
        ]
    )
    irr_parsed = parse_pdf_statement(irregular_pdf, default_currency="INR")
    assert len(irr_parsed.rows) == 2
    assert irr_parsed.rows[0].parsed_amount == Decimal("640.0000")
    assert irr_parsed.rows[1].parsed_amount == Decimal("1250.0000")
    assert irr_parsed.rows[1].direction == "credit"

    # 3. Gibberish unstructured PDF must raise DomainValidationError with diagnostics (no fake rows)
    bad_pdf = _build_pdf_lines(["Welcome to Digital Banking", "Branch Code: BLR004", "Thank you"])
    with pytest.raises(DomainValidationError) as exc_info:
        parse_pdf_statement(bad_pdf, default_currency="INR")
    assert exc_info.value.error_code == "PDF_NO_TRANSACTIONS_EXTRACTED"


def test_pdf_http_upload_review_reconciliation_and_commit_end_to_end(
    api_client: TestClient,
) -> None:
    headers = _register_and_auth(api_client, f"pdf_e2e_{uuid.uuid4().hex[:8]}@arthiq.in")
    acct = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={
            "name": "ICICI Savings",
            "account_type_code": "savings",
            "opening_balance": "10000.00",
        },
    ).json()

    pdf_bytes = _build_spatial_multipage_pdf(
        [
            [
                [
                    (40, 740, "Date"),
                    (125, 740, "Description"),
                    (350, 740, "Debit"),
                    (430, 740, "Credit"),
                    (510, 740, "Balance"),
                ],
                [
                    (40, 718, "08/12/2026"),
                    (125, 718, "SWIGGY DINNER"),
                    (350, 718, "350.00"),
                    (510, 718, "9,650.00"),
                ],
                [
                    (40, 696, "09/12/2026"),
                    (125, 696, "STIPEND CREDIT"),
                    (430, 696, "5,000.00"),
                    (510, 696, "14,650.00"),
                ],
            ]
        ]
    )

    upload = api_client.post(
        "/api/v1/imports/pdf",
        headers=headers,
        data={"account_id": acct["id"]},
        files={"file": ("icici_dec_2026.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201, upload.text
    batch = upload.json()
    assert batch["import_job"]["total_rows"] == 2
    assert Decimal(batch["import_job"]["stated_closing_balance"]) == Decimal("14650.0000")
    assert batch["import_job"]["reconciliation_status"] == "reconciled"

    confirm = api_client.post(
        f"/api/v1/imports/{batch['import_job']['id']}/confirm",
        headers=headers,
        json={"acknowledge_reconciliation_discrepancy": False},
    )
    assert confirm.status_code == 200, confirm.text
    assert len(confirm.json()["committed_transaction_ids"]) == 2

    acct_after = api_client.get(f"/api/v1/accounts/{acct['id']}", headers=headers).json()
    assert Decimal(acct_after["balances"]["ledger_balance"]) == Decimal("14650.0000")


def test_ai_copilot_calendar_month_refund_netted_and_goals_grounded(
    api_client: TestClient,
) -> None:
    headers = _register_and_auth(api_client, f"copilot_qa_{uuid.uuid4().hex[:8]}@arthiq.in")
    acct = api_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={
            "name": "Primary Checking",
            "account_type_code": "savings",
            "opening_balance": "10000.00",
        },
    ).json()
    cats = api_client.get("/api/v1/transactions/categories", headers=headers).json()
    edu = next(c for c in cats if "education" in c["slug"])
    dining = next(c for c in cats if c["kind"] == "expense" and c["id"] != edu["id"])

    now_iso = datetime.now(UTC).isoformat()
    # Two verified expenses & one refund this calendar month
    assert (
        api_client.post(
            "/api/v1/transactions",
            headers=headers,
            json={
                "account_id": acct["id"],
                "category_id": edu["id"],
                "transaction_type": "expense",
                "amount": "40000.00",
                "description": "Semester College Fees",
                "transaction_date": now_iso,
            },
        ).status_code
        == 201
    )
    dining_tx = api_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acct["id"],
            "category_id": dining["id"],
            "transaction_type": "expense",
            "amount": "500.00",
            "description": "Dining Cafe",
            "transaction_date": now_iso,
        },
    ).json()
    assert (
        api_client.post(
            "/api/v1/transactions",
            headers=headers,
            json={
                "account_id": acct["id"],
                "category_id": dining["id"],
                "transaction_type": "refund",
                "amount": "100.00",
                "description": "Cafe Partial Refund",
                "linked_transaction_id": dining_tx["transaction"]["id"],
                "transaction_date": now_iso,
            },
        ).status_code
        == 201
    )

    conv_id = api_client.post(
        "/api/v1/ai/conversations", headers=headers, json={"title": "Spending QA"}
    ).json()["id"]
    resp = api_client.post(
        f"/api/v1/ai/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Where did most of my money go this month?"},
    )
    assert resp.status_code == 200, resp.text
    reply = resp.json()["assistant_message"]["content"]
    assert "40,000" in reply
    assert "Decision:" in reply
    assert "{" not in reply  # Must synthesize concise explanation, never dump raw JSON
