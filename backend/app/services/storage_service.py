"""Private document validation and user-isolated local storage service."""

from __future__ import annotations

import hashlib
import io
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader

from app.core.config import Settings
from app.core.exceptions import DomainValidationError, NotFoundError

ALLOWED_EXTENSIONS: dict[str, set[str]] = {
    "csv": {".csv", ".txt"},
    "pdf": {".pdf"},
    "receipt": {".png", ".jpg", ".jpeg"},
}

DANGEROUS_PREFIXES = (
    b"MZ",  # Windows PE/EXE
    b"\x7fELF",  # Linux ELF
    b"#!",  # Script shebang
    b"PK\x03\x04",  # ZIP/Office archive disguised as CSV/PDF
)

MAX_IMAGE_PIXELS = 40_000_000  # 40 MP cap against decompression bombs


@dataclass(frozen=True)
class StoredDocumentPayload:
    """Validated, privately persisted upload metadata."""

    storage_key: str
    sanitized_filename: str
    mime_type: str
    byte_size: int
    sha256_hash: str


def sanitize_filename(filename: str) -> str:
    """Strip directory components and unsafe characters."""
    base = Path(filename or "upload").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return (cleaned or "document")[:180]


def validate_upload_content(
    *,
    raw_bytes: bytes,
    filename: str,
    expected_kind: str,
    max_size_bytes: int,
    max_pdf_pages: int = 100,
) -> tuple[str, str]:
    """Validate size, extension, magic bytes, and structural integrity.

    Returns (sanitized_filename, canonical_mime_type).
    """
    if not raw_bytes:
        raise DomainValidationError("Uploaded file is empty.", error_code="EMPTY_FILE")
    if len(raw_bytes) > max_size_bytes:
        raise DomainValidationError(
            f"Uploaded file exceeds maximum allowed size of {max_size_bytes} bytes.",
            error_code="FILE_TOO_LARGE",
        )

    sanitized = sanitize_filename(filename)
    ext = Path(sanitized).suffix.lower()
    allowed_exts = ALLOWED_EXTENSIONS.get(expected_kind)
    if allowed_exts is None or ext not in allowed_exts:
        raise DomainValidationError(
            f"Unsupported file extension {ext!r} for {expected_kind} upload.",
            error_code="UNSUPPORTED_FILE_TYPE",
        )

    for prefix in DANGEROUS_PREFIXES:
        if raw_bytes.startswith(prefix):
            raise DomainValidationError(
                "Uploaded file header failed security content inspection.",
                error_code="UNSAFE_FILE_CONTENT",
            )

    if expected_kind == "csv":
        if b"\x00" in raw_bytes[:8192]:
            raise DomainValidationError(
                "Binary NUL bytes detected in CSV upload.",
                error_code="INVALID_CSV_CONTENT",
            )
        return sanitized, "text/csv"

    if expected_kind == "pdf":
        if not raw_bytes.lstrip()[:8].startswith(b"%PDF-"):
            raise DomainValidationError(
                "File does not carry a valid PDF signature.",
                error_code="INVALID_PDF_CONTENT",
            )
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            if reader.is_encrypted:
                raise DomainValidationError(
                    "Password-protected PDFs are not supported. Export an unlocked PDF.",
                    error_code="ENCRYPTED_PDF",
                )
            if len(reader.pages) == 0:
                raise DomainValidationError("PDF contains zero pages.", error_code="EMPTY_PDF")
            if len(reader.pages) > max_pdf_pages:
                raise DomainValidationError(
                    f"PDF exceeds maximum page limit ({max_pdf_pages}).",
                    error_code="PDF_TOO_MANY_PAGES",
                )
        except DomainValidationError:
            raise
        except Exception as exc:
            raise DomainValidationError(
                "Uploaded PDF could not be parsed safely.",
                error_code="CORRUPT_PDF",
            ) from exc
        return sanitized, "application/pdf"

    # Receipt image (PNG / JPEG)
    is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = raw_bytes.startswith(b"\xff\xd8\xff")
    if ext == ".png" and not is_png:
        raise DomainValidationError(
            "File extension is .png but content does not match PNG magic bytes.",
            error_code="INVALID_IMAGE_MAGIC",
        )
    if ext in (".jpg", ".jpeg") and not is_jpeg:
        raise DomainValidationError(
            "File extension is JPEG but content does not match JPEG magic bytes.",
            error_code="INVALID_IMAGE_MAGIC",
        )

    previous_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise DomainValidationError(
            "Uploaded receipt image is corrupted or exceeds safe pixel bounds.",
            error_code="INVALID_IMAGE_CONTENT",
        ) from exc
    finally:
        Image.MAX_IMAGE_PIXELS = previous_max

    mime = "image/png" if is_png else "image/jpeg"
    return sanitized, mime


class PrivateDocumentStorage:
    """Stores financial statements and receipts outside any public static directory."""

    def __init__(self, settings: Settings) -> None:
        self._root = Path(settings.local_storage_root).resolve()
        self._root.mkdir(parents=True, exist_ok=True)

    def save_private(
        self,
        *,
        user_id: uuid.UUID,
        raw_bytes: bytes,
        sanitized_filename: str,
        mime_type: str,
    ) -> StoredDocumentPayload:
        sha256_hash = hashlib.sha256(raw_bytes).hexdigest()
        user_dir = self._root / str(user_id)
        user_dir.mkdir(parents=True, exist_ok=True)

        unique_name = f"{uuid.uuid4().hex}_{sanitized_filename}"
        storage_key = f"{user_id}/{unique_name}"
        target_path = (self._root / storage_key).resolve()
        if not str(target_path).startswith(str(self._root)):
            raise DomainValidationError("Invalid storage path.")

        target_path.write_bytes(raw_bytes)
        return StoredDocumentPayload(
            storage_key=storage_key,
            sanitized_filename=sanitized_filename,
            mime_type=mime_type,
            byte_size=len(raw_bytes),
            sha256_hash=sha256_hash,
        )

    def read_private(self, storage_key: str) -> bytes:
        target_path = (self._root / storage_key).resolve()
        if not str(target_path).startswith(str(self._root)) or not target_path.is_file():
            raise NotFoundError("Stored document file could not be found.")
        return target_path.read_bytes()
