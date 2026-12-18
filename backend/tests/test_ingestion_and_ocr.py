"""Tests for Prompt 04: CSV, PDF, OCR, normalisation, duplicates, review & security."""

from __future__ import annotations

import io
from decimal import Decimal
from pathlib import Path

import pytest
from app.core.config import Settings
from app.core.database import get_db
from app.main import create_app
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont


def _build_text_pdf(lines: list[str]) -> bytes:
    """Create a minimal valid text-based PDF-1.4 document with zero external PDF-writer deps."""
    escaped = [ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for ln in lines]
    ops = ["BT", "/F1 10 Tf", "40 760 Td", "14 TL"]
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
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("ascii")
        + stream_bytes
        + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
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


def _render_text_image(lines: list[str], *, fmt: str = "PNG") -> bytes:
    """Render crisp synthetic receipt or scanned statement page for real Tesseract OCR tests."""
    img = Image.new("RGB", (1100, 120 + 48 * len(lines)), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 28)
    except OSError:
        font = ImageFont.load_default()
    y = 40
    for line in lines:
        draw.text((40, y), line, fill=(15, 15, 15), font=font)
        y += 46
    out = io.BytesIO()
    img.save(out, format=fmt)
    return out.getvalue()


@pytest.fixture
def ingestion_client(tmp_path: Path, db_session_factory) -> TestClient:  # type: ignore[no-untyped-def]
    settings = Settings(
        app_env="test",
        app_debug=False,
        default_currency="INR",
        log_level="WARNING",
        jwt_secret_key="ingestion_test_secret_key_at_least_32_characters",
        local_storage_root=str(tmp_path / "private_docs"),
        max_upload_size_bytes=512_000,
    )
    app = create_app(settings=settings)

    def _override_db():
        s = db_session_factory()
        try:
            yield s
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override_db
    return TestClient(app)


def _setup_user_and_account(
    client: TestClient, email: str, opening: str = "50000.00"
) -> tuple[dict[str, str], str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword#2026"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    acct = client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Primary Bank", "account_type_code": "savings", "opening_balance": opening},
    )
    assert acct.status_code == 201
    return headers, acct.json()["id"]


def test_csv_normalisation_duplicates_correction_and_commit(ingestion_client: TestClient) -> None:
    headers, acct_id = _setup_user_and_account(ingestion_client, "csv_flow@example.in", "10000.00")

    # Existing posted transaction + second account for transfer test
    acct_2 = ingestion_client.post(
        "/api/v1/accounts",
        headers=headers,
        json={"name": "Cash Wallet", "account_type_code": "cash", "opening_balance": "0.00"},
    ).json()["id"]

    existing = ingestion_client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": acct_id,
            "amount": "450.00",
            "currency": "INR",
            "transaction_type": "expense",
            "merchant_name": "Swiggy",
            "description": "UPI DR SWIGGY 450",
            "transaction_date": "2026-12-10T12:00:00+05:30",
        },
    )
    assert existing.status_code == 201

    # Synthetic Indian bank CSV statement with:
    # 1) Exact duplicate of Swiggy 450
    # 2) Similar amount (150.00) legitimate transaction at Metro vs Uber (NOT duplicate)
    # 3) Another 150.00 legitimate transaction at Uber on same day
    # 4) Salary credit
    # 5) Invalid row (bad date + negative amount)
    csv_text = "\n".join(
        [
            "Txn Date,Narration,Withdrawal Amt.,Deposit Amt.,Ref No",
            "10/12/2026,UPI/DR/SWIGGY/450,450.00,,UTR1001",
            "11/12/2026,UPI/435219801/metro@okicici,150.00,,UTR1002",
            "11/12/2026,UBER INDIA SYSTEMS,150.00,,UTR1003",
            "12/12/2026,NEFT/SALARY-DEC2026,,40000.00,UTR1004",
            "bad-date,Broken row,-99.00,,UTR1005",
        ]
    ).encode("utf-8-sig")

    up = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("hdfc_dec.csv", csv_text, "text/csv")},
    )
    assert up.status_code == 201, up.text
    detail = up.json()
    job = detail["import_job"]
    rows = detail["rows"]
    assert job["status"] == "review_required"
    assert job["total_rows"] == 5
    assert job["duplicate_rows"] == 1
    assert job["invalid_rows"] == 1

    # Exact duplicate auto-excluded; both Rs.150 rows (Metro vs Uber) are NOT flagged duplicate
    assert rows[0]["duplicate_status"] == "exact_duplicate"
    assert rows[0]["is_excluded"] is True
    assert rows[1]["duplicate_status"] == "none"
    assert rows[1]["merchant_name"] == "Metro Rail"
    assert rows[2]["duplicate_status"] == "none"
    assert rows[2]["merchant_name"] == "Uber"
    assert rows[3]["transaction_type"] == "income"
    assert rows[4]["review_status"] == "invalid"
    assert len(rows[4]["validation_errors"]) >= 1

    # Repeated upload of identical file returns same idempotent import batch
    up_repeat = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("hdfc_dec.csv", csv_text, "text/csv")},
    )
    assert up_repeat.json()["import_job"]["id"] == job["id"]

    # User corrects row #5 (fixes date & positive amount, marks as transfer to Cash Wallet)
    fixed = ingestion_client.patch(
        f"/api/v1/imports/{job['id']}/rows/{rows[4]['id']}",
        headers=headers,
        json={
            "parsed_date": "2026-12-13",
            "parsed_amount": "1000.00",
            "transaction_type": "transfer",
            "direction": "debit",
            "counterparty_account_id": acct_2,
            "normalized_description": "Transfer to Cash Wallet",
            "is_excluded": False,
        },
    )
    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["validation_errors"] == []
    assert fixed.json()["user_corrected"] is True

    # Confirm & commit (row 0 excluded as duplicate; rows 1..4 committed through TransactionService)
    confirmed = ingestion_client.post(
        f"/api/v1/imports/{job['id']}/confirm",
        headers=headers,
        json={"reviewer_notes": "Verified December statement"},
    )
    assert confirmed.status_code == 200, confirmed.text
    conf_data = confirmed.json()
    assert len(conf_data["committed_transaction_ids"]) == 4
    assert conf_data["skipped_count"] == 1
    assert conf_data["import_job"]["status"] == "committed"

    # Idempotent re-confirm does not duplicate transactions
    reconf = ingestion_client.post(
        f"/api/v1/imports/{job['id']}/confirm",
        headers=headers,
        json={},
    )
    assert reconf.status_code == 200
    assert reconf.json()["committed_transaction_ids"] == conf_data["committed_transaction_ids"]

    # Check ledger balances & transfer neutrality:
    # Account 1: 10000 - 450 (initial) - 150 (Metro) - 150 (Uber)
    #            + 40000 (Salary) - 1000 (Transfer) = 48250.0000
    # Account 2: 0 + 1000 (Transfer) = 1000.0000
    acct1_after = ingestion_client.get(f"/api/v1/accounts/{acct_id}", headers=headers).json()
    acct2_after = ingestion_client.get(f"/api/v1/accounts/{acct_2}", headers=headers).json()
    assert acct1_after["balances"]["ledger_balance"] == "48250.0000"
    assert acct2_after["balances"]["ledger_balance"] == "1000.0000"

    summary = ingestion_client.get("/api/v1/transactions/summary", headers=headers).json()
    assert summary["gross_income"] == "40000.0000"
    assert summary["gross_expense"] == "750.0000"
    assert summary["internal_transfer_volume"] == "1000.0000"


def test_csv_reconciliation_discrepancy_and_cancellation(ingestion_client: TestClient) -> None:
    headers, acct_id = _setup_user_and_account(ingestion_client, "recon@example.in", "5000.00")

    csv_data = (
        b"Date;Description;Amount;Type;Balance\n" b"14/12/2026;ZOMATO ORDER;500.00;DR;9999.00\n"
    )

    up = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("semicolon.csv", csv_data, "text/csv")},
    )
    assert up.status_code == 201
    job = up.json()["import_job"]
    # Expected closing is 5000 - 500 = 4500, stated is 9999 -> discrepancy!
    assert job["reconciliation_status"] == "discrepancy"
    assert Decimal(job["reconciliation_diff"]) == Decimal("5499.0000")

    # Confirm without acknowledgement is blocked
    blocked = ingestion_client.post(
        f"/api/v1/imports/{job['id']}/confirm",
        headers=headers,
        json={},
    )
    assert blocked.status_code == 422
    assert blocked.json()["error"]["code"] == "RECONCILIATION_DISCREPANCY"

    # Cancel import leaves ledger untouched
    cancelled = ingestion_client.post(f"/api/v1/imports/{job['id']}/cancel", headers=headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert (
        ingestion_client.get(f"/api/v1/accounts/{acct_id}", headers=headers).json()["balances"][
            "ledger_balance"
        ]
        == "5000.0000"
    )


def test_text_pdf_and_scanned_pdf_ocr_fallback(ingestion_client: TestClient) -> None:
    headers, acct_id = _setup_user_and_account(ingestion_client, "pdfs@example.in", "20000.00")

    # 1. Text-based PDF statement
    text_pdf = _build_text_pdf(
        [
            "ARTHIQ SYNTHETIC BANK STATEMENT",
            "01/12/2026 NEFT/SALARY-DEC2026 60000.00 CR 80000.00 CR",
            "03/12/2026 UPI/DR/SWIGGY/450 450.00 DR 79550.00 CR",
            "05/12/2026 UPI/REFUND/SWIGGY 150.00 CR 79700.00 CR",
        ]
    )
    res_text = ingestion_client.post(
        "/api/v1/imports/pdf",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("statement_text.pdf", text_pdf, "application/pdf")},
    )
    assert res_text.status_code == 201, res_text.text
    detail_text = res_text.json()
    assert detail_text["import_job"]["metadata_json"]["processor"] == "pdfplumber_text"
    assert detail_text["import_job"]["total_rows"] == 3
    assert detail_text["rows"][2]["transaction_type"] == "refund"

    # 2. Scanned image-only PDF (triggers Tesseract OCR fallback!)
    scanned_png = _render_text_image(
        [
            "08/12/2026 UPI/DR/BIGBASKET 1200.00 DR",
            "09/12/2026 UBER TRIP 320.00 DR",
        ]
    )
    with Image.open(io.BytesIO(scanned_png)) as img:
        pdf_buf = io.BytesIO()
        img.convert("RGB").save(pdf_buf, format="PDF", resolution=150.0)
        scanned_pdf = pdf_buf.getvalue()

    res_scan = ingestion_client.post(
        "/api/v1/imports/pdf",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("statement_scanned.pdf", scanned_pdf, "application/pdf")},
    )
    assert res_scan.status_code == 201, res_scan.text
    assert res_scan.json()["import_job"]["metadata_json"]["processor"] == "pdf_ocr_fallback"
    assert res_scan.json()["import_job"]["total_rows"] >= 1


def test_receipt_ocr_extraction_and_low_confidence_review(ingestion_client: TestClient) -> None:
    headers, acct_id = _setup_user_and_account(ingestion_client, "ocr@example.in", "5000.00")

    receipt_png = _render_text_image(
        [
            "APOLLO PHARMACY BENGALURU",
            "Date: 15/12/2026",
            "Paracetamol 650mg    120.00",
            "GST 12%              14.40",
            "GRAND TOTAL INR 134.40",
        ],
        fmt="PNG",
    )
    res = ingestion_client.post(
        "/api/v1/imports/receipt",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("apollo_receipt.png", receipt_png, "image/png")},
    )
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["import_job"]["status"] == "review_required"
    row = data["rows"][0]
    assert row["parsed_date"] == "2026-12-15"
    assert row["parsed_amount"] == "134.4000"
    assert row["tax_amount"] == "14.4000"
    assert row["parsed_currency"] == "INR"
    assert Decimal(row["confidence"]) > Decimal("0")

    # Blank/unreadable receipt produces explicit validation errors rather than inventing totals
    blank_img = _render_text_image(["   "], fmt="JPEG")
    blank_res = ingestion_client.post(
        "/api/v1/imports/receipt",
        headers=headers,
        data={"account_id": acct_id},
        files={"file": ("blank.jpg", blank_img, "image/jpeg")},
    )
    assert blank_res.status_code == 201
    blank_row = blank_res.json()["rows"][0]
    assert blank_row["review_status"] == "invalid"
    assert len(blank_row["validation_errors"]) >= 2


def test_ingestion_security_cross_user_isolation_and_malicious_uploads(
    ingestion_client: TestClient,
) -> None:
    headers_a, acct_a = _setup_user_and_account(ingestion_client, "owner_a@example.in")
    headers_b, _ = _setup_user_and_account(ingestion_client, "attacker_b@example.in")

    # Spoofed PE executable disguised as CSV rejected
    bad_exe = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers_a,
        data={"account_id": acct_a},
        files={"file": ("evil.csv", b"MZ\x90\x00\x03\x00", "text/csv")},
    )
    assert bad_exe.status_code == 422
    assert bad_exe.json()["error"]["code"] == "UNSAFE_FILE_CONTENT"

    # Spoofed magic bytes (JPEG header inside .png) rejected
    bad_magic = ingestion_client.post(
        "/api/v1/imports/receipt",
        headers=headers_a,
        data={"account_id": acct_a},
        files={"file": ("fake.png", b"\xff\xd8\xff\xe0not_png", "image/png")},
    )
    assert bad_magic.status_code == 422
    assert bad_magic.json()["error"]["code"] == "INVALID_IMAGE_MAGIC"

    # Oversized upload rejected
    huge = b"Date,Description,Amount\n" + (b"01/12/2026,Test,10.00\n" * 30000)
    oversized = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers_a,
        data={"account_id": acct_a},
        files={"file": ("huge.csv", huge, "text/csv")},
    )
    assert oversized.status_code == 422
    assert oversized.json()["error"]["code"] == "FILE_TOO_LARGE"

    # Missing columns rejected cleanly
    missing_cols = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers_a,
        data={"account_id": acct_a},
        files={"file": ("bad_cols.csv", b"Foo,Bar\n1,2\n", "text/csv")},
    )
    assert missing_cols.status_code == 422
    assert missing_cols.json()["error"]["code"] == "CSV_MISSING_COLUMNS"

    # Valid upload by User A -> User B cannot view, edit, confirm, cancel, or download document
    good_csv = b"Date,Description,Amount,Type\n12/12/2026,SWIGGY,250.00,DR\n"
    up = ingestion_client.post(
        "/api/v1/imports/csv",
        headers=headers_a,
        data={"account_id": acct_a},
        files={"file": ("private.csv", good_csv, "text/csv")},
    )
    assert up.status_code == 201
    job_id = up.json()["import_job"]["id"]
    doc_id = up.json()["import_job"]["document_id"]
    row_id = up.json()["rows"][0]["id"]

    assert ingestion_client.get(f"/api/v1/imports/{job_id}", headers=headers_b).status_code == 404
    assert (
        ingestion_client.patch(
            f"/api/v1/imports/{job_id}/rows/{row_id}",
            headers=headers_b,
            json={"is_excluded": True},
        ).status_code
        == 404
    )
    assert (
        ingestion_client.post(
            f"/api/v1/imports/{job_id}/confirm", headers=headers_b, json={}
        ).status_code
        == 404
    )
    assert (
        ingestion_client.post(f"/api/v1/imports/{job_id}/cancel", headers=headers_b).status_code
        == 404
    )
    assert (
        ingestion_client.get(f"/api/v1/imports/documents/{doc_id}", headers=headers_b).status_code
        == 404
    )

    # Owner A CAN download private document cleanly with nosniff header
    dl = ingestion_client.get(f"/api/v1/imports/documents/{doc_id}", headers=headers_a)
    assert dl.status_code == 200
    assert dl.headers["x-content-type-options"] == "nosniff"
    assert dl.content == good_csv
