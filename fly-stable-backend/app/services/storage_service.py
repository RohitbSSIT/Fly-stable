"""Private file storage on AWS S3. Files are never public; reads use short-lived presigned URLs.

In development without AWS_S3_BUCKET, files are kept in a local folder instead and served
through HMAC-signed, expiring links, so uploads and downloads behave the same way locally.
"""

import hashlib
import hmac
import logging
import re
import time
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException, status

from app.core.config import BASE_DIR, settings


logger = logging.getLogger(__name__)


@lru_cache
def _client():
    region = settings.AWS_REGION
    return boto3.client(
        "s3",
        region_name=region,
        # Regional endpoint: presigned URLs on the global endpoint can redirect and fail outside us-east-1.
        endpoint_url=f"https://s3.{region}.amazonaws.com" if region else None,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID or None,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY or None,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "virtual"},
            retries={"max_attempts": 3, "mode": "standard"},
        ),
    )


LOCAL_STORAGE_DIR = BASE_DIR / ".local_storage"
_LOCAL_KEY = re.compile(r"^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.[a-z0-9]{2,5}$")


def _uses_local_storage() -> bool:
    return not settings.AWS_S3_BUCKET and settings.APP_ENV == "development"


def _local_path(key: str) -> Path:
    if not _LOCAL_KEY.fullmatch(key):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    return LOCAL_STORAGE_DIR / key


def _local_signature(key: str, expires: int, filename: str) -> str:
    message = f"{key}:{expires}:{filename}".encode()
    return hmac.new(settings.JWT_SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def read_local_object(key: str, expires: int, filename: str, signature: str) -> Path:
    """The file behind a signed local download link (development only)."""
    valid = (
        _uses_local_storage()
        and expires >= time.time()
        and hmac.compare_digest(signature, _local_signature(key, expires, filename))
    )
    path = _local_path(key)
    if not valid or not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    return path


def _bucket() -> str:
    if not settings.AWS_S3_BUCKET:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is not configured.",
        )
    return settings.AWS_S3_BUCKET


def _storage_error(action: str, exc: Exception) -> HTTPException:
    logger.error("S3 %s failed (%s).", action, type(exc).__name__)
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="File storage is unavailable. Please try again.",
    )


def put_private_object(key: str, body: bytes, content_type: str) -> None:
    if _uses_local_storage():
        path = _local_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
        return
    bucket = _bucket()
    try:
        _client().put_object(
            Bucket=bucket,
            Key=key,
            Body=body,
            ContentType=content_type,
            ServerSideEncryption="AES256",
        )
    except (BotoCoreError, ClientError) as exc:
        raise _storage_error("upload", exc) from exc


def delete_object(key: str) -> None:
    """Best-effort cleanup; failures are logged, not raised."""
    if _uses_local_storage():
        _local_path(key).unlink(missing_ok=True)
        return
    try:
        _client().delete_object(Bucket=_bucket(), Key=key)
    except (BotoCoreError, ClientError, HTTPException) as exc:
        logger.warning("S3 delete failed (%s).", type(exc).__name__)


def presigned_download_url(key: str, filename: str) -> str:
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", filename)[:100] or "document"
    if _uses_local_storage():
        expires = int(time.time()) + settings.S3_PRESIGNED_URL_EXPIRE_SECONDS
        query = urlencode(
            {"expires": expires, "name": safe_name, "signature": _local_signature(key, expires, safe_name)}
        )
        return f"/api/storage/{key}?{query}"
    bucket = _bucket()
    try:
        return _client().generate_presigned_url(
            "get_object",
            Params={
                "Bucket": bucket,
                "Key": key,
                "ResponseContentDisposition": f'attachment; filename="{safe_name}"',
            },
            ExpiresIn=settings.S3_PRESIGNED_URL_EXPIRE_SECONDS,
        )
    except (BotoCoreError, ClientError) as exc:
        raise _storage_error("presign", exc) from exc
