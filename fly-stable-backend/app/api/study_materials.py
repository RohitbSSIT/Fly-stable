from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db, get_optional_user
from app.models.user import User
from app.schemas.study_material import (
    StudyMaterialCreate,
    StudyMaterialUpdate,
    StudyMaterialResponse,
)
from app.services.study_material_service import StudyMaterialService

router = APIRouter(tags=["Study Materials"])


# PUBLIC API 1: Get published study materials for a module
@router.get(
    "/api/modules/{module_id}/study-materials",
    response_model=list[StudyMaterialResponse],
)
def get_module_study_materials(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    service = StudyMaterialService(db)

    try:
        return service.get_published_materials(module_id, current_user)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# PUBLIC API 2: Get one published study material
@router.get(
    "/api/study-materials/{material_id}",
    response_model=StudyMaterialResponse,
)
def get_public_study_material(
    material_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    service = StudyMaterialService(db)

    try:
        return service.get_public_material(material_id, current_user)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 1: Create study material
@router.post(
    "/api/admin/modules/{module_id}/study-materials",
    response_model=StudyMaterialResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_study_material(
    module_id: UUID,
    material_data: StudyMaterialCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = StudyMaterialService(db)

    try:
        return service.create_material(
            module_id=module_id,
            material_data=material_data,
            current_user_id=current_user.id,
        )
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create study material.",
        ) from error


# ADMIN API 2: Get all materials for a module
@router.get(
    "/api/admin/modules/{module_id}/study-materials",
    response_model=list[StudyMaterialResponse],
)
def get_admin_module_study_materials(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = StudyMaterialService(db)

    try:
        return service.get_admin_materials_by_module(module_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 3: Get one material, including unpublished materials
@router.get(
    "/api/admin/study-materials/{material_id}",
    response_model=StudyMaterialResponse,
)
def get_admin_study_material(
    material_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = StudyMaterialService(db)

    try:
        return service.get_admin_material(material_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 4: Update study material
@router.patch(
    "/api/admin/study-materials/{material_id}",
    response_model=StudyMaterialResponse,
)
def update_study_material(
    material_id: UUID,
    material_data: StudyMaterialUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = StudyMaterialService(db)

    try:
        return service.update_material(
            material_id=material_id,
            material_data=material_data,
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
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update study material.",
        ) from error


# ADMIN API 5: Delete study material permanently
@router.delete(
    "/api/admin/study-materials/{material_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_study_material(
    material_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = StudyMaterialService(db)

    try:
        service.delete_material(material_id)
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete study material.",
        ) from error

    return None
