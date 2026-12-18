# ArthIQ — Transaction Ingestion, OCR & Data Verification Pipeline

**Implementation**: `backend/app/services/ingestion_service.py`, `storage_service.py`, `normalisation.py`, `duplicate_detector.py`, `ingestion/{csv_parser,pdf_parser,ocr_parser}.py`, `backend/app/api/v1/imports.py`

---

## 1. Evidence-First Pipeline

```text
UPLOAD → VALIDATE → EXTRACT → NORMALISE → MATCH → DETECT DUPLICATES → REVIEW → CONFIRM → COMMIT
```

1. **Upload & Security Validation (`storage_service.py`)**:
   - Enforces non-empty size `<= MAX_UPLOAD_SIZE_BYTES` (`10 MB` default).
   - Strips directory traversal characters; blocks executable/archive magic bytes (`MZ`, `\x7fELF`, `#!`, `PK\x03\x04`).
   - Validates `.csv` text encoding without NUL bytes; `.pdf` `%PDF-` signature, encryption status, and `MAX_PDF_PAGES`; `.png`/`.jpg` magic bytes and Pillow pixel limit (`40 MP` against decompression bombs).
   - Stores files privately under `LOCAL_STORAGE_ROOT/<user_id>/<uuid>_<sanitized>` and computes SHA-256 checksums for idempotent re-upload handling.
2. **Modular Parsers (`services/ingestion/`)**:
   - **CSV (`csv_parser.py`)**: Encoding detection (`utf-8-sig`, `utf-8`, `cp1252`, `latin-1`), delimiter sniffing (`,`, `;`, `\t`, `|`), flexible Indian bank header aliases (HDFC/ICICI/SBI/Axis/Kotak/Generic), optional custom `column_mapping`, split Debit/Credit or signed Amount+Type handling, and row-level validation errors.
   - **PDF (`pdf_parser.py`)**: `pdfplumber` + `pypdf` table and line extraction, closing balance extraction, and automatic **Tesseract OCR fallback** (`pypdfium2` page rendering + `pytesseract`) for scanned/image-only pages (`< 40` meaningful characters).
   - **Receipt OCR (`ocr_parser.py`)**: Pillow EXIF rotation, grayscale, autocontrast, upscaling (`< 900px`), and Tesseract `image_to_string` + `image_to_data` confidence scoring extracting merchant, date, total amount, GST/tax amount, and currency without inventing missing fields.
3. **Normalisation & Duplicate Detection**:
   - `normalisation.py`: Preserves raw narration while cleaning UPI/NEFT/IMPS tokens, resolves canonical merchants (`Swiggy`, `Zomato`, `BigBasket`, `Uber`, `IRCTC`, UPI handles, user aliases), classifies `income`/`expense`/`transfer`/`refund`/`reversal`, and suggests seeded/rule-matched categories.
   - `duplicate_detector.py`: Matches against existing account ledger rows by date window, exact `Decimal` amount, direction, external reference, and description/merchant similarity (`exact_duplicate` vs. `possible_duplicate`), avoiding false merges on distinct merchants with identical amounts.
4. **Review & Atomic Commit (`TransactionService`)**:
   - Staged rows remain in `transaction_import_rows` (`status='review_required'`) until the user inspects, corrects (`PATCH /imports/{id}/rows/{row_id}`), or cancels (`POST /imports/{id}/cancel`).
   - Closing-balance discrepancies block silent auto-commit unless explicitly acknowledged (`acknowledge_reconciliation_discrepancy=true`).
   - Confirmation (`POST /imports/{id}/confirm`) commits non-excluded rows **exclusively through `TransactionService.create_transaction`** with deterministic `Idempotency-Key` (`import:{import_id}:row:{row_index}`) and records `DocumentReview` + `AuditEvent`.
