from hashlib import sha256
from json import dumps
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.student_request_key import StudentRequestKey


def reserve_student_request(
    db: Session, student_id: UUID, operation: str, key: UUID | None, payload: dict,
) -> tuple[UUID, bool]:
    """Reserve the resource ID in the same transaction as the requested creation."""
    resource_id = uuid4()
    if key is None:
        return resource_id, False
    fingerprint = sha256(dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    inserted = db.scalar(
        insert(StudentRequestKey).values(
            student_id=student_id, operation=operation, key=key, fingerprint=fingerprint, resource_id=resource_id,
        ).on_conflict_do_nothing().returning(StudentRequestKey.resource_id)
    )
    if inserted is not None:
        return inserted, False
    existing = db.get(StudentRequestKey, (student_id, operation, key))
    if existing.fingerprint != fingerprint:
        raise HTTPException(status_code=409, detail="This Idempotency-Key was already used with a different request.")
    return existing.resource_id, True
