from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db
from app.models.user import User
from app.schemas.subject import (
    CurriculumSubject,
    SubjectCreate,
    SubjectResponse,
    SubjectUpdate,
)
from app.services.subject_service import SubjectService

router = APIRouter(tags=["Subjects"])


# PUBLIC API 1: Get all active subjects
@router.get(
    "/api/subjects/",
    response_model=list[SubjectResponse],
)
def get_subjects(db: Session = Depends(get_db)):
    service = SubjectService(db)
    return service.get_active_subjects()


# PUBLIC: the whole Study Hub tree (subjects → books → published modules) in one request
@router.get("/api/curriculum", response_model=list[CurriculumSubject])
def get_curriculum(db: Session = Depends(get_db)):
    return SubjectService(db).get_curriculum()


# PUBLIC API 2: Get one active subject
@router.get(
    "/api/subjects/{subject_id}",
    response_model=SubjectResponse,
)
def get_subject(
    subject_id: UUID,
    db: Session = Depends(get_db),
):
    service = SubjectService(db)

    try:
        return service.get_active_subject(subject_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 1: Get all subjects, including inactive subjects
@router.get(
    "/api/admin/subjects",
    response_model=list[SubjectResponse],
)
def get_admin_subjects(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = SubjectService(db)
    return service.get_all_subjects()


# ADMIN API 2: Get one subject, including inactive subjects
@router.get(
    "/api/admin/subjects/{subject_id}",
    response_model=SubjectResponse,
)
def get_admin_subject(
    subject_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = SubjectService(db)

    try:
        return service.get_admin_subject(subject_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 3: Create a subject
@router.post(
    "/api/admin/subjects",
    response_model=SubjectResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_subject(
    subject_data: SubjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = SubjectService(db)

    try:
        return service.create_subject(
            subject_data=subject_data,
            current_user_id=current_user.id,
        )
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A subject with this code already exists.",
        ) from error


# ADMIN API 4: Update a subject
@router.put(
    "/api/admin/subjects/{subject_id}",
    response_model=SubjectResponse,
)
def update_subject(
    subject_id: UUID,
    subject_data: SubjectUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = SubjectService(db)

    try:
        return service.update_subject(
            subject_id=subject_id,
            subject_data=subject_data,
            current_user_id=current_user.id,
        )
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ValueError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A subject with this code already exists.",
        ) from error


# ADMIN API 5: Deactivate a subject (soft delete)
@router.delete("/api/admin/subjects/{subject_id}")
def deactivate_subject(
    subject_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = SubjectService(db)

    try:
        service.deactivate_subject(
            subject_id=subject_id,
            current_user_id=current_user.id,
        )
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ValueError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not deactivate the subject.",
        ) from error

    return {"message": "Subject deactivated successfully."}
