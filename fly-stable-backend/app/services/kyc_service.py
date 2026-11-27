from pathlib import PurePath
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.kyc_document import KYCDocument
from app.models.user import User
from app.services import storage_service


# The file type is taken from the content, never from the client's filename or header.
_SIGNATURES = (
    (b"%PDF-", "application/pdf", "pdf"),
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
)


def _detect_type(data: bytes) -> tuple[str, str]:
    for signature, content_type, extension in _SIGNATURES:
        if data.startswith(signature):
            return content_type, extension
    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Upload a PDF, JPEG or PNG file.",
    )


def upload_document(db: Session, user: User, document_type: str, upload: UploadFile) -> KYCDocument:
    max_bytes = settings.KYC_MAX_UPLOAD_MB * 1024 * 1024
    data = upload.file.read(max_bytes + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The file is empty.")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"The file must be at most {settings.KYC_MAX_UPLOAD_MB} MB.",
        )
    content_type, extension = _detect_type(data)

    key = f"kyc/{user.id}/{uuid4().hex}.{extension}"
    storage_service.put_private_object(key, data, content_type)
    document = KYCDocument(
        user_id=user.id,
        document_type=document_type,
        storage_key=key,
        original_filename=PurePath(upload.filename or "document").name[:255],
        content_type=content_type,
        size_bytes=len(data),
    )
    try:
        db.add(document)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        storage_service.delete_object(key)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save the document.",
        ) from exc
    db.refresh(document)
    return document


def list_documents(db: Session, user_id: UUID) -> list[KYCDocument]:
    return list(
        db.scalars(
            select(KYCDocument)
            .where(KYCDocument.user_id == user_id)
            .order_by(KYCDocument.created_at.desc())
        ).all()
    )


def has_documents(db: Session, user_id: UUID) -> bool:
    return db.scalar(select(KYCDocument.id).where(KYCDocument.user_id == user_id).limit(1)) is not None


def download_link(db: Session, user: User, document_id: UUID) -> dict:
    """A short-lived download URL, for the document's owner or an admin only."""
    document = db.get(KYCDocument, document_id)
    if document is None or (document.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    return {
        "url": storage_service.presigned_download_url(document.storage_key, document.original_filename),
        "expires_in": settings.S3_PRESIGNED_URL_EXPIRE_SECONDS,
    }
