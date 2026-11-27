from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db
from app.models.user import User
from app.schemas.module import ModuleCreate, ModuleResponse, ModuleUpdate
from app.services.module_service import ModuleService

router = APIRouter(tags=["Study Modules"])


# PUBLIC API 1: List published modules
@router.get(
    "/api/books/{book_id}/modules",
    response_model=list[ModuleResponse],
)
def list_modules(
    book_id: UUID,
    db: Session = Depends(get_db),
):
    service = ModuleService(db)
    return service.list_published_modules(book_id)


# PUBLIC API 2: Get one published module
@router.get(
    "/api/books/{book_id}/modules/{module_id}",
    response_model=ModuleResponse,
)
def get_module(
    book_id: UUID,
    module_id: UUID,
    db: Session = Depends(get_db),
):
    service = ModuleService(db)

    try:
        return service.get_published_module(book_id, module_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 1: Create module under a book
@router.post(
    "/api/admin/books/{book_id}/modules",
    response_model=ModuleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_module(
    book_id: UUID,
    module_data: ModuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = ModuleService(db)

    try:
        return service.create_module(
            book_id=book_id,
            module_data=module_data,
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


# ADMIN API 2: List all modules under a book
# Includes unpublished modules
@router.get(
    "/api/admin/books/{book_id}/modules",
    response_model=list[ModuleResponse],
)
def get_modules_by_book(
    book_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = ModuleService(db)

    try:
        return service.get_admin_modules_by_book(book_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 3: Get one module, including unpublished modules
@router.get(
    "/api/admin/modules/{module_id}",
    response_model=ModuleResponse,
)
def get_admin_module(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = ModuleService(db)

    try:
        return service.get_admin_module(module_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# ADMIN API 4: Update module
@router.put(
    "/api/admin/modules/{module_id}",
    response_model=ModuleResponse,
)
def update_module(
    module_id: UUID,
    module_data: ModuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = ModuleService(db)

    try:
        return service.update_module(
            module_id=module_id,
            module_data=module_data,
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


# ADMIN API 5: Unpublish module (soft action)
@router.delete("/api/admin/modules/{module_id}")
def unpublish_module(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = ModuleService(db)

    try:
        service.unpublish_module(
            module_id=module_id,
            current_user_id=current_user.id,
        )
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error

    return {"message": "Module unpublished successfully."}
