"""User-isolated repository for documents, import batches, staged rows, and extraction jobs."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.accounts import AccountImport, AccountStatement
from app.models.documents import (
    DocumentReview,
    ExtractedField,
    ExtractionJob,
    UploadedDocument,
)
from app.models.transactions import MerchantAlias, TransactionCategoryRule, TransactionImportRow


class IngestionRepository:
    """Enforces authenticated user_id isolation across all ingestion and document tables."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_existing_import_by_sha(
        self, user_id: uuid.UUID, account_id: uuid.UUID, file_sha256: str
    ) -> AccountImport | None:
        stmt = select(AccountImport).where(
            AccountImport.user_id == user_id,
            AccountImport.account_id == account_id,
            AccountImport.file_sha256 == file_sha256,
        )
        return self._db.scalar(stmt)

    def create_document(self, doc: UploadedDocument) -> UploadedDocument:
        self._db.add(doc)
        self._db.flush()
        return doc

    def get_document(self, user_id: uuid.UUID, document_id: uuid.UUID) -> UploadedDocument | None:
        stmt = select(UploadedDocument).where(
            UploadedDocument.id == document_id,
            UploadedDocument.user_id == user_id,
        )
        return self._db.scalar(stmt)

    def create_statement(self, stmt_row: AccountStatement) -> AccountStatement:
        self._db.add(stmt_row)
        self._db.flush()
        return stmt_row

    def create_import(self, imp: AccountImport) -> AccountImport:
        self._db.add(imp)
        self._db.flush()
        return imp

    def get_import(
        self, user_id: uuid.UUID, import_id: uuid.UUID, *, for_update: bool = False
    ) -> AccountImport | None:
        stmt = select(AccountImport).where(
            AccountImport.id == import_id,
            AccountImport.user_id == user_id,
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self._db.scalar(stmt)

    def list_imports(
        self, user_id: uuid.UUID, *, limit: int = 50, offset: int = 0
    ) -> list[AccountImport]:
        stmt = (
            select(AccountImport)
            .where(AccountImport.user_id == user_id)
            .order_by(AccountImport.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self._db.scalars(stmt).all())

    def add_import_rows(self, rows: list[TransactionImportRow]) -> None:
        self._db.add_all(rows)
        self._db.flush()

    def list_import_rows(
        self, user_id: uuid.UUID, import_id: uuid.UUID
    ) -> list[TransactionImportRow]:
        stmt = (
            select(TransactionImportRow)
            .where(
                TransactionImportRow.user_id == user_id,
                TransactionImportRow.import_id == import_id,
            )
            .order_by(TransactionImportRow.row_index.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_import_row(
        self, user_id: uuid.UUID, import_id: uuid.UUID, row_id: uuid.UUID
    ) -> TransactionImportRow | None:
        stmt = select(TransactionImportRow).where(
            TransactionImportRow.id == row_id,
            TransactionImportRow.import_id == import_id,
            TransactionImportRow.user_id == user_id,
        )
        return self._db.scalar(stmt)

    def create_extraction_job(self, job: ExtractionJob) -> ExtractionJob:
        self._db.add(job)
        self._db.flush()
        return job

    def add_extracted_fields(self, fields: list[ExtractedField]) -> None:
        if fields:
            self._db.add_all(fields)
            self._db.flush()

    def list_extracted_fields_for_document(
        self, user_id: uuid.UUID, document_id: uuid.UUID
    ) -> list[ExtractedField]:
        stmt = (
            select(ExtractedField)
            .join(ExtractionJob, ExtractionJob.id == ExtractedField.job_id)
            .where(
                ExtractionJob.user_id == user_id,
                ExtractionJob.document_id == document_id,
                ExtractedField.user_id == user_id,
            )
        )
        return list(self._db.scalars(stmt).all())

    def add_document_review(
        self,
        *,
        user_id: uuid.UUID,
        document_id: uuid.UUID,
        decision: str,
        notes: str | None = None,
    ) -> DocumentReview | None:
        job = self._db.scalar(
            select(ExtractionJob)
            .where(ExtractionJob.user_id == user_id, ExtractionJob.document_id == document_id)
            .order_by(ExtractionJob.created_at.desc())
        )
        if job is None:
            return None
        review = DocumentReview(
            user_id=user_id,
            job_id=job.id,
            decision=decision,
            reviewer_notes=notes,
        )
        self._db.add(review)
        self._db.flush()
        return review

    def get_user_category_rules(self, user_id: uuid.UUID) -> list[tuple[str, str]]:
        from app.models.transactions import TransactionCategory

        stmt = (
            select(TransactionCategoryRule.pattern, TransactionCategory.slug)
            .join(
                TransactionCategory,
                TransactionCategory.id == TransactionCategoryRule.category_id,
            )
            .where(
                TransactionCategoryRule.user_id == user_id,
                TransactionCategoryRule.is_active.is_(True),
            )
            .order_by(TransactionCategoryRule.priority.asc())
        )
        return [(row[0], row[1]) for row in self._db.execute(stmt).all()]

    def get_user_merchant_aliases(self, user_id: uuid.UUID) -> list[tuple[str, str, str | None]]:
        from app.models.transactions import Merchant, TransactionCategory

        stmt = (
            select(
                MerchantAlias.alias_pattern,
                Merchant.display_name,
                TransactionCategory.slug,
            )
            .join(Merchant, Merchant.id == MerchantAlias.merchant_id)
            .outerjoin(
                TransactionCategory,
                TransactionCategory.id == Merchant.default_category_id,
            )
            .where((MerchantAlias.user_id == user_id) | (MerchantAlias.user_id.is_(None)))
        )
        return [(row[0], row[1], row[2]) for row in self._db.execute(stmt).all()]
