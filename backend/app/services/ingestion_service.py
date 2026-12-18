"""Evidence-first statement & receipt ingestion pipeline service."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, time
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import ConflictError, DomainValidationError, NotFoundError
from app.core.seed import seed_system_reference_data
from app.models.accounts import AccountImport, AccountStatement
from app.models.documents import ExtractedField, ExtractionJob, UploadedDocument
from app.models.transactions import TransactionImportRow
from app.repositories.account_repo import AccountRepository
from app.repositories.audit_repo import AuditRepository
from app.repositories.ingestion_repo import IngestionRepository
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.common import TransactionStatus, TransactionType
from app.schemas.imports import (
    ExtractedFieldResponse,
    ImportBatchDetailResponse,
    ImportConfirmRequest,
    ImportConfirmResponse,
    ImportJobSummaryResponse,
    ImportListResponse,
    ImportRowResponse,
    ImportRowUpdateRequest,
)
from app.schemas.transactions import TransactionCreateRequest
from app.services.duplicate_detector import detect_row_duplicate
from app.services.financial_engine import compute_account_balances, signed_account_effect
from app.services.ingestion.csv_parser import parse_csv_statement
from app.services.ingestion.ocr_parser import parse_receipt_image
from app.services.ingestion.pdf_parser import parse_pdf_statement
from app.services.ingestion.types import ParsedImportOutput
from app.services.normalisation import (
    compute_row_fingerprint,
    normalise_transaction_record,
)
from app.services.storage_service import PrivateDocumentStorage, validate_upload_content
from app.services.transaction_service import TransactionService


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _to_import_summary(imp: AccountImport) -> ImportJobSummaryResponse:
    return ImportJobSummaryResponse(
        id=imp.id,
        account_id=imp.account_id,
        document_id=imp.document_id,
        source_format=imp.source_format,
        file_sha256=imp.file_sha256,
        status=imp.status,
        total_rows=imp.total_rows,
        committed_rows=imp.committed_rows,
        duplicate_rows=imp.duplicate_rows,
        invalid_rows=imp.invalid_rows,
        stated_closing_balance=imp.stated_closing_balance,
        reconciliation_status=imp.reconciliation_status,
        reconciliation_diff=imp.reconciliation_diff,
        error_message=imp.error_message,
        metadata_json=imp.metadata_json,
        created_at=_to_utc(imp.created_at),
        updated_at=_to_utc(imp.updated_at),
        confirmed_at=_to_utc(imp.confirmed_at) if imp.confirmed_at else None,
        cancelled_at=_to_utc(imp.cancelled_at) if imp.cancelled_at else None,
    )


def _to_row_response(row: TransactionImportRow) -> ImportRowResponse:
    return ImportRowResponse(
        id=row.id,
        row_index=row.row_index,
        parsed_date=row.parsed_date,
        parsed_amount=row.parsed_amount,
        parsed_currency=row.parsed_currency,
        transaction_type=row.transaction_type,
        direction=row.direction,
        merchant_name=row.merchant_name,
        parsed_description=row.parsed_description,
        normalized_description=row.normalized_description,
        external_ref=row.external_ref,
        tax_amount=row.tax_amount,
        suggested_category_id=row.suggested_category_id,
        confidence=f"{row.confidence:.4f}" if row.confidence is not None else None,
        duplicate_status=row.duplicate_status,
        matched_transaction_id=row.matched_transaction_id,
        counterparty_account_id=row.counterparty_account_id,
        linked_transaction_id=row.linked_transaction_id,
        validation_errors=[str(e) for e in row.validation_errors],
        is_excluded=row.is_excluded,
        user_corrected=row.user_corrected,
        committed_transaction_id=row.committed_transaction_id,
        review_status=row.review_status,
        raw_payload=row.raw_payload,
    )


class IngestionService:
    """Evidence-first statement & receipt ingestion pipeline."""

    def __init__(self, db: Session, settings: Settings) -> None:
        self._db = db
        self._settings = settings
        self._accounts = AccountRepository(db)
        self._transactions = TransactionRepository(db)
        self._ingestion = IngestionRepository(db)
        self._audit = AuditRepository(db)
        self._storage = PrivateDocumentStorage(settings)

    def ingest_upload(
        self,
        *,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
        source_format: str,
        filename: str,
        raw_bytes: bytes,
        column_mapping_json: str | None = None,
        stated_closing_balance: Decimal | None = None,
        request_id: str | None = None,
    ) -> ImportBatchDetailResponse:
        seed_system_reference_data(self._db)
        account = self._accounts.get_account(user_id, account_id)
        if account is None:
            raise NotFoundError("Target account not found.")
        if account.is_archived:
            raise DomainValidationError("Cannot import statements into an archived account.")

        sanitized_name, canonical_mime = validate_upload_content(
            raw_bytes=raw_bytes,
            filename=filename,
            expected_kind=source_format,
            max_size_bytes=self._settings.max_upload_size_bytes,
            max_pdf_pages=self._settings.max_pdf_pages,
        )
        stored = self._storage.save_private(
            user_id=user_id,
            raw_bytes=raw_bytes,
            sanitized_filename=sanitized_name,
            mime_type=canonical_mime,
        )

        # Idempotent repeated file upload check per (user_id, file_sha256, account_id)
        existing_import = self._ingestion.get_existing_import_by_sha(
            user_id, account_id, stored.sha256_hash
        )
        if existing_import is not None:
            return self.get_import_detail(user_id, existing_import.id)

        col_mapping: dict[str, str] | None = None
        if column_mapping_json:
            try:
                parsed_map = json.loads(column_mapping_json)
                if not isinstance(parsed_map, dict):
                    raise ValueError("column_mapping must be a JSON object")
                col_mapping = {str(k): str(v) for k, v in parsed_map.items()}
            except ValueError as exc:
                raise DomainValidationError(f"Invalid column_mapping JSON: {exc}") from exc

        doc = UploadedDocument(
            user_id=user_id,
            original_filename=stored.sanitized_filename,
            mime_type=stored.mime_type,
            byte_size=stored.byte_size,
            sha256_hash=stored.sha256_hash,
            storage_key=stored.storage_key,
            document_kind=source_format,
        )
        self._ingestion.create_document(doc)

        parsed_output: ParsedImportOutput
        if source_format == "csv":
            parsed_output = parse_csv_statement(
                raw_bytes,
                default_currency=account.currency,
                column_mapping=col_mapping,
            )
        elif source_format == "pdf":
            parsed_output = parse_pdf_statement(
                raw_bytes,
                default_currency=account.currency,
                tesseract_cmd=self._settings.tesseract_cmd,
            )
        else:
            parsed_output = parse_receipt_image(
                raw_bytes,
                default_currency=account.currency,
                tesseract_cmd=self._settings.tesseract_cmd,
            )

        job = ExtractionJob(
            user_id=user_id,
            document_id=doc.id,
            processor=parsed_output.processor,
            status="completed",
        )
        self._ingestion.create_extraction_job(job)

        extracted_models = [
            ExtractedField(
                user_id=user_id,
                job_id=job.id,
                field_name=ef.field_name,
                field_value=ef.field_value,
                confidence=ef.confidence,
            )
            for ef in parsed_output.extracted_fields
        ]
        self._ingestion.add_extracted_fields(extracted_models)

        effective_closing = stated_closing_balance or parsed_output.stated_closing_balance
        statement_id: uuid.UUID | None = None
        valid_dates = [r.parsed_date for r in parsed_output.rows if r.parsed_date is not None]
        if effective_closing is not None and valid_dates:
            stmt_record = self._ingestion.create_statement(
                AccountStatement(
                    user_id=user_id,
                    account_id=account.id,
                    period_start=min(valid_dates),
                    period_end=max(valid_dates),
                    stated_closing_balance=effective_closing,
                    reconciliation_status="pending",
                    currency=account.currency,
                )
            )
            statement_id = stmt_record.id

        # Normalise, resolve merchants/categories, and detect duplicates deterministically
        categories = self._transactions.list_categories_for_user(user_id)
        slug_to_cat_id = {c.slug: c.id for c in categories}
        user_rules = self._ingestion.get_user_category_rules(user_id)
        custom_aliases = self._ingestion.get_user_merchant_aliases(user_id)
        existing_txs = self._transactions.list_for_account(user_id, account.id)
        current_breakdown = compute_account_balances(
            existing_txs,
            currency=account.currency,
            normal_balance=account.account_type.normal_balance,
            credit_limit=account.credit_limit,
        )

        imp = AccountImport(
            user_id=user_id,
            account_id=account.id,
            statement_id=statement_id,
            document_id=doc.id,
            source_format=source_format,
            file_sha256=stored.sha256_hash,
            status="review_required",
            total_rows=len(parsed_output.rows),
            stated_closing_balance=effective_closing,
            metadata_json={
                "processor": parsed_output.processor,
                "filename": stored.sanitized_filename,
                "warnings": parsed_output.warnings,
            },
        )
        self._ingestion.create_import(imp)

        staged_models: list[TransactionImportRow] = []
        seen_batch_keys: dict[tuple[object, Decimal, str, str], int] = {}
        dup_count = 0
        invalid_count = 0
        staged_net_effect = Decimal("0.0000")

        for cand in parsed_output.rows:
            norm = normalise_transaction_record(
                raw_description=cand.raw_description,
                direction=cand.direction,
                custom_aliases=custom_aliases,
                user_rules=user_rules,
            )
            dup = detect_row_duplicate(
                tx_date=cand.parsed_date,
                amount=cand.parsed_amount,
                direction=cand.direction,
                raw_description=cand.raw_description,
                cleaned_description=norm.cleaned_description,
                merchant_name=norm.merchant_name,
                external_ref=cand.external_ref,
                existing_transactions=existing_txs,
                seen_batch_keys=seen_batch_keys,  # type: ignore[arg-type]
                row_index=cand.row_index,
            )

            errors = list(cand.validation_errors)
            if cand.parsed_currency != account.currency:
                errors.append(
                    f"Row currency {cand.parsed_currency} differs from "
                    f"account currency {account.currency}"
                )

            if errors:
                invalid_count += 1
            if dup.status != "none":
                dup_count += 1
            if not errors and dup.status == "none" and cand.parsed_amount > Decimal("0"):
                staged_net_effect += signed_account_effect(
                    direction=cand.direction, amount=cand.parsed_amount
                )

            fp = compute_row_fingerprint(
                account_id=account.id,
                tx_date=cand.parsed_date,
                amount=cand.parsed_amount,
                direction=cand.direction,
                description=norm.cleaned_description or cand.raw_description,
                external_ref=cand.external_ref,
            )

            cat_id = (
                slug_to_cat_id.get(norm.suggested_category_slug)
                if norm.suggested_category_slug
                else None
            )
            row_conf = min(cand.confidence, norm.confidence)
            if dup.reason and dup.status != "none":
                raw_payload = {**cand.raw_payload, "duplicate_reason": dup.reason}
            else:
                raw_payload = cand.raw_payload

            staged_models.append(
                TransactionImportRow(
                    user_id=user_id,
                    import_id=imp.id,
                    row_index=cand.row_index,
                    row_fingerprint=fp,
                    raw_payload=raw_payload,
                    parsed_amount=cand.parsed_amount,
                    parsed_currency=cand.parsed_currency,
                    parsed_date=cand.parsed_date,
                    parsed_description=cand.raw_description[:512],
                    normalized_description=norm.cleaned_description[:512],
                    merchant_name=norm.merchant_name,
                    transaction_type=norm.transaction_type,
                    direction=cand.direction,
                    external_ref=cand.external_ref,
                    tax_amount=cand.tax_amount,
                    suggested_category_id=cat_id,
                    confidence=row_conf,
                    duplicate_status=dup.status,
                    matched_transaction_id=dup.matched_transaction_id,
                    validation_errors=errors,
                    is_excluded=bool(errors or dup.status == "exact_duplicate"),
                    review_status="invalid" if errors else "review_required",
                )
            )

        self._ingestion.add_import_rows(staged_models)
        imp.duplicate_rows = dup_count
        imp.invalid_rows = invalid_count

        if effective_closing is not None:
            projected_closing = current_breakdown.ledger_balance + staged_net_effect
            diff = (effective_closing - projected_closing).quantize(Decimal("0.0001"))
            imp.reconciliation_diff = diff
            imp.reconciliation_status = "reconciled" if diff == Decimal("0.0000") else "discrepancy"

        self._audit.record(
            user_id=user_id,
            action="import.staged",
            resource_type="account_import",
            resource_id=str(imp.id),
            metadata={
                "source_format": source_format,
                "total_rows": imp.total_rows,
                "duplicate_rows": dup_count,
                "invalid_rows": invalid_count,
            },
            request_id=request_id,
        )
        self._db.commit()
        return self.get_import_detail(user_id, imp.id)

    def list_imports(
        self, user_id: uuid.UUID, *, limit: int = 50, offset: int = 0
    ) -> ImportListResponse:
        rows = self._ingestion.list_imports(user_id, limit=limit, offset=offset)
        return ImportListResponse(
            items=[_to_import_summary(imp) for imp in rows],
            total=len(rows),
        )

    def get_import_detail(
        self, user_id: uuid.UUID, import_id: uuid.UUID
    ) -> ImportBatchDetailResponse:
        imp = self._ingestion.get_import(user_id, import_id)
        if imp is None:
            raise NotFoundError("Import job not found.")
        rows = self._ingestion.list_import_rows(user_id, imp.id)
        fields: list[ExtractedField] = []
        if imp.document_id is not None:
            fields = self._ingestion.list_extracted_fields_for_document(user_id, imp.document_id)
        return ImportBatchDetailResponse(
            import_job=_to_import_summary(imp),
            rows=[_to_row_response(r) for r in rows],
            extracted_fields=[
                ExtractedFieldResponse(
                    field_name=f.field_name,
                    field_value=f.field_value,
                    confidence=f"{f.confidence:.4f}",
                )
                for f in fields
            ],
        )

    def update_import_row(
        self,
        user_id: uuid.UUID,
        import_id: uuid.UUID,
        row_id: uuid.UUID,
        payload: ImportRowUpdateRequest,
    ) -> ImportRowResponse:
        imp = self._ingestion.get_import(user_id, import_id, for_update=True)
        if imp is None:
            raise NotFoundError("Import job not found.")
        if imp.status in ("committed", "cancelled"):
            raise ConflictError(f"Cannot edit rows of a {imp.status} import.")

        row = self._ingestion.get_import_row(user_id, import_id, row_id)
        if row is None:
            raise NotFoundError("Staged import row not found.")

        account = self._accounts.get_account(user_id, imp.account_id)
        if account is None:
            raise NotFoundError("Target account not found.")

        if payload.parsed_date is not None:
            row.parsed_date = payload.parsed_date
        if payload.parsed_amount is not None:
            row.parsed_amount = payload.parsed_amount
        if payload.parsed_currency is not None:
            row.parsed_currency = payload.parsed_currency
        if payload.transaction_type is not None:
            row.transaction_type = payload.transaction_type.value
        if payload.direction is not None:
            row.direction = payload.direction
        if payload.merchant_name is not None:
            row.merchant_name = payload.merchant_name.strip() or None
        if payload.normalized_description is not None:
            row.normalized_description = payload.normalized_description.strip()
        if payload.suggested_category_id is not None:
            if (
                self._transactions.get_category_for_user(user_id, payload.suggested_category_id)
                is None
            ):
                raise NotFoundError("Category not found.")
            row.suggested_category_id = payload.suggested_category_id
        if payload.counterparty_account_id is not None:
            if self._accounts.get_account(user_id, payload.counterparty_account_id) is None:
                raise NotFoundError("Counterparty account not found.")
            row.counterparty_account_id = payload.counterparty_account_id
        if payload.linked_transaction_id is not None:
            if self._transactions.get_by_id(user_id, payload.linked_transaction_id) is None:
                raise NotFoundError("Linked transaction not found.")
            row.linked_transaction_id = payload.linked_transaction_id
        if payload.is_excluded is not None:
            row.is_excluded = payload.is_excluded

        # Re-evaluate validation errors cleanly after user correction
        new_errors: list[object] = []
        if row.parsed_date is None:
            new_errors.append("Valid transaction date is required")
        if Decimal(row.parsed_amount) <= Decimal("0"):
            new_errors.append("Amount must be greater than zero")
        if row.parsed_currency != account.currency:
            new_errors.append(f"Row currency {row.parsed_currency} must match {account.currency}")
        if not (row.normalized_description or row.parsed_description).strip():
            new_errors.append("Description cannot be empty")
        row.validation_errors = new_errors
        row.review_status = "invalid" if new_errors else "corrected"
        row.user_corrected = True

        all_rows = self._ingestion.list_import_rows(user_id, imp.id)
        imp.invalid_rows = sum(1 for r in all_rows if r.validation_errors)

        self._db.commit()
        return _to_row_response(row)

    def confirm_import(
        self,
        user_id: uuid.UUID,
        import_id: uuid.UUID,
        payload: ImportConfirmRequest,
        *,
        request_id: str | None = None,
    ) -> ImportConfirmResponse:
        imp = self._ingestion.get_import(user_id, import_id, for_update=True)
        if imp is None:
            raise NotFoundError("Import job not found.")
        if imp.status == "cancelled":
            raise ConflictError("Cancelled import cannot be confirmed.")
        if imp.status == "committed":
            rows = self._ingestion.list_import_rows(user_id, imp.id)
            existing_committed_ids = [
                r.committed_transaction_id for r in rows if r.committed_transaction_id
            ]
            return ImportConfirmResponse(
                import_job=_to_import_summary(imp),
                committed_transaction_ids=existing_committed_ids,
                skipped_count=sum(1 for r in rows if r.committed_transaction_id is None),
            )

        if (
            imp.reconciliation_status == "discrepancy"
            and not payload.acknowledge_reconciliation_discrepancy
        ):
            raise DomainValidationError(
                f"Statement closing balance discrepancy of {imp.reconciliation_diff} detected. "
                "Review staged rows or set acknowledge_reconciliation_discrepancy=true to commit.",
                error_code="RECONCILIATION_DISCREPANCY",
            )

        rows = self._ingestion.list_import_rows(user_id, imp.id)
        selected_set = (
            set(payload.selected_row_ids) if payload.selected_row_ids is not None else None
        )

        to_commit: list[TransactionImportRow] = []
        skipped_count = 0
        for row in rows:
            include = (
                (row.id in selected_set) if selected_set is not None else (not row.is_excluded)
            )
            if not include:
                row.review_status = "excluded"
                row.is_excluded = True
                skipped_count += 1
                continue
            if (
                row.validation_errors
                or row.parsed_date is None
                or Decimal(row.parsed_amount) <= Decimal("0")
            ):
                raise DomainValidationError(
                    f"Row #{row.row_index} has unresolved validation errors: "
                    f"{row.validation_errors}",
                    error_code="INVALID_IMPORT_ROW",
                )
            to_commit.append(row)

        if not to_commit:
            raise DomainValidationError(
                "No valid rows selected to commit.",
                error_code="NO_ROWS_TO_COMMIT",
            )

        tx_service = TransactionService(self._db)
        committed_ids: list[uuid.UUID] = []

        for row in to_commit:
            assert row.parsed_date is not None
            tx_type = TransactionType(row.transaction_type)
            if tx_type == TransactionType.TRANSFER and row.counterparty_account_id is None:
                raise DomainValidationError(
                    f"Row #{row.row_index} is typed as transfer and "
                    "requires counterparty_account_id.",
                    error_code="MISSING_COUNTERPARTY_ACCOUNT",
                )

            desc = (row.normalized_description or row.parsed_description).strip()
            created = tx_service.create_transaction(
                user_id,
                TransactionCreateRequest(
                    account_id=imp.account_id,
                    counterparty_account_id=row.counterparty_account_id,
                    amount=row.parsed_amount,
                    currency=row.parsed_currency,
                    transaction_type=tx_type,
                    direction=row.direction,  # type: ignore[arg-type]
                    merchant_name=row.merchant_name,
                    description=desc,
                    category_id=row.suggested_category_id,
                    transaction_date=datetime.combine(row.parsed_date, time(12, 0), tzinfo=UTC),
                    posting_date=row.parsed_date,
                    status=TransactionStatus.POSTED,
                    source=f"import_{imp.source_format}",
                    linked_transaction_id=row.linked_transaction_id,
                    user_confirmed=True,
                    notes=f"Imported from {imp.metadata_json.get('filename', imp.source_format)}"
                    + (f" | Ref: {row.external_ref}" if row.external_ref else ""),
                ),
                idempotency_key=f"import:{imp.id}:row:{row.row_index}",
                request_id=request_id,
            )
            # Link import_reference_id on the committed ledger row
            tx_model = self._transactions.get_by_id(user_id, created.transaction.id)
            if tx_model is not None:
                tx_model.import_reference_id = row.id
            row.committed_transaction_id = created.transaction.id
            row.review_status = "committed"
            committed_ids.append(created.transaction.id)

        imp.status = "committed"
        imp.committed_rows = len(committed_ids)
        imp.confirmed_at = datetime.now(UTC)
        if imp.document_id is not None:
            self._ingestion.add_document_review(
                user_id=user_id,
                document_id=imp.document_id,
                decision="approved",
                notes=payload.reviewer_notes,
            )

        self._audit.record(
            user_id=user_id,
            action="import.confirmed",
            resource_type="account_import",
            resource_id=str(imp.id),
            metadata={"committed_rows": imp.committed_rows, "skipped_rows": skipped_count},
            request_id=request_id,
        )
        self._db.commit()
        return ImportConfirmResponse(
            import_job=_to_import_summary(imp),
            committed_transaction_ids=committed_ids,
            skipped_count=skipped_count,
        )

    def cancel_import(
        self,
        user_id: uuid.UUID,
        import_id: uuid.UUID,
        *,
        request_id: str | None = None,
    ) -> ImportJobSummaryResponse:
        imp = self._ingestion.get_import(user_id, import_id, for_update=True)
        if imp is None:
            raise NotFoundError("Import job not found.")
        if imp.status == "committed":
            raise ConflictError("Committed imports cannot be cancelled.")
        if imp.status != "cancelled":
            imp.status = "cancelled"
            imp.cancelled_at = datetime.now(UTC)
            for row in self._ingestion.list_import_rows(user_id, imp.id):
                row.review_status = "cancelled"
                row.is_excluded = True
            if imp.document_id is not None:
                self._ingestion.add_document_review(
                    user_id=user_id,
                    document_id=imp.document_id,
                    decision="rejected",
                )
            self._audit.record(
                user_id=user_id,
                action="import.cancelled",
                resource_type="account_import",
                resource_id=str(imp.id),
                request_id=request_id,
            )
            self._db.commit()
        return _to_import_summary(imp)

    def get_private_document_bytes(
        self, user_id: uuid.UUID, document_id: uuid.UUID
    ) -> tuple[bytes, str, str]:
        doc = self._ingestion.get_document(user_id, document_id)
        if doc is None:
            raise NotFoundError("Document not found.")
        content = self._storage.read_private(doc.storage_key)
        return content, doc.mime_type, doc.original_filename
