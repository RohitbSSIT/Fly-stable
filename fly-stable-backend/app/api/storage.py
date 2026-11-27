from fastapi import APIRouter, Query
from fastapi.responses import FileResponse

from app.services import storage_service


router = APIRouter(tags=["Storage"])


# Development only: serves files saved by the local stand-in for S3 through signed, expiring links.
@router.get("/api/storage/{key:path}", include_in_schema=False)
def download_local_file(
    key: str,
    expires: int = Query(...),
    name: str = Query(..., max_length=100),
    signature: str = Query(..., max_length=64),
):
    path = storage_service.read_local_object(key, expires, name, signature)
    return FileResponse(path, filename=name, headers={"Cache-Control": "private, no-store"})
