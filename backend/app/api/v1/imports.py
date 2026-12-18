"""Statement & receipt upload, review, confirmation, and private document endpoints."""

from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import AuthenticatedUser, get_current_user, get_request_id, rate_limit
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.money import parse_exact_decimal
from app.schemas.imports import (
    ImportBatchDetailResponse,
    ImportConfirmRequest,
    ImportConfirmResponse,
    ImportJobSummaryResponse,
    ImportListResponse,
    ImportRowResponse,
    ImportRowUpdateRequest,
)
from app.services.ingestion_service import IngestionService
from app.services.storage_service import sanitize_filename

router = APIRouter(prefix="/imports", tags=["Imports"])


def _parse_optional_balance(raw: str | None) -> Decimal | None:
    if raw is None or not raw.strip():
        return None
    return parse_exact_decimal(raw)


@router.post(
    "/csv",
    response_model=ImportBatchDetailResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("imports_upload", max_requests=20, window_seconds=60))],
    summary="Upload and stage a CSV bank statement for review",
)
async def upload_csv_statement(
    account_id: uuid.UUID = Form(...),
    file: UploadFile = File(...),
    column_mapping: str | None = Form(default=None),
    stated_closing_balance: str | None = Form(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportBatchDetailResponse:
    raw_bytes = await file.read(settings.max_upload_size_bytes + 1)
    return IngestionService(db, settings).ingest_upload(
        user_id=current_user.id,
        account_id=account_id,
        source_format="csv",
        filename=file.filename or "statement.csv",
        raw_bytes=raw_bytes,
        column_mapping_json=column_mapping,
        stated_closing_balance=_parse_optional_balance(stated_closing_balance),
        request_id=get_request_id(),
    )


@router.post(
    "/pdf",
    response_model=ImportBatchDetailResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("imports_upload", max_requests=20, window_seconds=60))],
    summary="Upload and parse a PDF bank statement (with OCR fallback for scanned pages)",
)
async def upload_pdf_statement(
    account_id: uuid.UUID = Form(...),
    file: UploadFile = File(...),
    stated_closing_balance: str | None = Form(default=None),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportBatchDetailResponse:
    raw_bytes = await file.read(settings.max_upload_size_bytes + 1)
    return IngestionService(db, settings).ingest_upload(
        user_id=current_user.id,
        account_id=account_id,
        source_format="pdf",
        filename=file.filename or "statement.pdf",
        raw_bytes=raw_bytes,
        stated_closing_balance=_parse_optional_balance(stated_closing_balance),
        request_id=get_request_id(),
    )


@router.post(
    "/receipt",
    response_model=ImportBatchDetailResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("imports_upload", max_requests=20, window_seconds=60))],
    summary="Upload a receipt image for Tesseract OCR extraction and review",
)
async def upload_receipt_image(
    account_id: uuid.UUID = Form(...),
    file: UploadFile = File(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportBatchDetailResponse:
    raw_bytes = await file.read(settings.max_upload_size_bytes + 1)
    return IngestionService(db, settings).ingest_upload(
        user_id=current_user.id,
        account_id=account_id,
        source_format="receipt",
        filename=file.filename or "receipt.png",
        raw_bytes=raw_bytes,
        request_id=get_request_id(),
    )


@router.get("", response_model=ImportListResponse, summary="List user import history")
def list_imports(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportListResponse:
    return IngestionService(db, settings).list_imports(current_user.id, limit=limit, offset=offset)


@router.get(
    "/documents/{document_id}",
    summary="Download privately stored document owned by authenticated user",
)
def download_private_document(
    document_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    content, mime_type, filename = IngestionService(db, settings).get_private_document_bytes(
        current_user.id, document_id
    )
    safe_name = sanitize_filename(filename)
    return Response(
        content=content,
        media_type=mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "no-store",
        },
    )


@router.get(
    "/{import_id}", response_model=ImportBatchDetailResponse, summary="Get staged import preview"
)
def get_import_detail(
    import_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportBatchDetailResponse:
    return IngestionService(db, settings).get_import_detail(current_user.id, import_id)


@router.patch(
    "/{import_id}/rows/{row_id}",
    response_model=ImportRowResponse,
    summary="Correct or exclude a staged import row prior to confirmation",
)
def update_import_row(
    import_id: uuid.UUID,
    row_id: uuid.UUID,
    payload: ImportRowUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportRowResponse:
    return IngestionService(db, settings).update_import_row(
        current_user.id, import_id, row_id, payload
    )


@router.post(
    "/{import_id}/confirm",
    response_model=ImportConfirmResponse,
    summary="Confirm reviewed rows and commit atomically through the ledger service",
)
def confirm_import(
    import_id: uuid.UUID,
    payload: ImportConfirmRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportConfirmResponse:
    return IngestionService(db, settings).confirm_import(
        current_user.id, import_id, payload, request_id=get_request_id()
    )


@router.post(
    "/{import_id}/cancel",
    response_model=ImportJobSummaryResponse,
    summary="Cancel staged import without mutating the ledger",
)
def cancel_import(
    import_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportJobSummaryResponse:
    return IngestionService(db, settings).cancel_import(
        current_user.id, import_id, request_id=get_request_id()
    )
