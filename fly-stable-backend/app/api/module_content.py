from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db, get_optional_user
from app.models.book import Book
from app.models.module import Module
from app.models.module_content_block import ModuleContentBlock
from app.models.subject import Subject
from app.models.user import User
from app.services.entitlement_service import ensure_book_content_access, ensure_module_access
from app.schemas.module_content import (
    ModuleContentBlockCreate,
    ModuleContentBlockUpdate,
    ModuleContentBlockResponse,
)

router = APIRouter(tags=["Module Content"])


def _open_book(db: Session, book_id: UUID) -> Book:
    """An active book of an active subject, as students see it in the Library."""
    book = db.scalar(
        select(Book)
        .join(Subject, Subject.id == Book.subject_id)
        .where(Book.id == book_id, Book.is_active.is_(True), Subject.is_active.is_(True))
    )
    if book is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return book


def _create_block(db: Session, current_user: User, content_data: ModuleContentBlockCreate, **parent) -> ModuleContentBlock:
    content_block = ModuleContentBlock(
        created_by=current_user.id,
        updated_by=current_user.id,
        **parent,
        **content_data.model_dump(),
    )
    try:
        db.add(content_block)
        db.commit()
        db.refresh(content_block)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create content block.",
        )
    return content_block


# =========================================================
# PUBLIC API: Published content placed directly in a book (no chapter)
# =========================================================
@router.get(
    "/api/books/{book_id}/content-blocks",
    response_model=list[ModuleContentBlockResponse],
)
def get_book_content_blocks(
    book_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    book = _open_book(db, book_id)
    ensure_book_content_access(db, current_user, book)
    return db.scalars(
        select(ModuleContentBlock)
        .where(ModuleContentBlock.book_id == book.id, ModuleContentBlock.is_published.is_(True))
        .order_by(ModuleContentBlock.display_order.asc(), ModuleContentBlock.created_at.asc())
    ).all()


# =========================================================
# PUBLIC API 1: Get published content blocks for a module
# =========================================================
@router.get(
    "/api/modules/{module_id}/content-blocks",
    response_model=list[ModuleContentBlockResponse],
)
def get_module_content_blocks(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    module = db.get(Module, module_id)

    if module is None or not module.is_published:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Module not found.",
        )
    ensure_module_access(db, current_user, module)

    statement = (
        select(ModuleContentBlock)
        .where(
            ModuleContentBlock.module_id == module_id,
            ModuleContentBlock.is_published.is_(True),
        )
        .order_by(ModuleContentBlock.display_order.asc())
    )

    return db.scalars(statement).all()


# =========================================================
# PUBLIC API 2: Get one published content block
# =========================================================
@router.get(
    "/api/content-blocks/{content_block_id}",
    response_model=ModuleContentBlockResponse,
)
def get_public_content_block(
    content_block_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    content_block = db.get(ModuleContentBlock, content_block_id)

    if content_block is None or not content_block.is_published:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content block not found.",
        )

    if content_block.book_id is not None:
        try:
            book = _open_book(db, content_block.book_id)
        except HTTPException:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content block not found.")
        ensure_book_content_access(db, current_user, book)
        return content_block

    module = db.get(Module, content_block.module_id)

    if module is None or not module.is_published:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content block not found.",
        )
    ensure_module_access(db, current_user, module)

    return content_block


# =========================================================
# ADMIN API 1: Create a content block
# =========================================================
@router.post(
    "/api/admin/modules/{module_id}/content-blocks",
    response_model=ModuleContentBlockResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_module_content_block(
    module_id: UUID,
    content_data: ModuleContentBlockCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    module = db.get(Module, module_id)

    if module is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Module not found.",
        )

    return _create_block(db, current_user, content_data, module_id=module_id)


# =========================================================
# ADMIN API: Content placed directly in a book (no part or chapter needed)
# =========================================================
@router.post(
    "/api/admin/books/{book_id}/content-blocks",
    response_model=ModuleContentBlockResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_book_content_block(
    book_id: UUID,
    content_data: ModuleContentBlockCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    if db.get(Book, book_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return _create_block(db, current_user, content_data, book_id=book_id)


@router.get(
    "/api/admin/books/{book_id}/content-blocks",
    response_model=list[ModuleContentBlockResponse],
)
def get_admin_book_content_blocks(
    book_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    """All of the book's direct content, drafts included."""
    if db.get(Book, book_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return db.scalars(
        select(ModuleContentBlock)
        .where(ModuleContentBlock.book_id == book_id)
        .order_by(ModuleContentBlock.display_order.asc(), ModuleContentBlock.created_at.asc())
    ).all()


# =========================================================
# ADMIN API 2: Get all content blocks for a module
# Includes unpublished content blocks
# =========================================================
@router.get(
    "/api/admin/modules/{module_id}/content-blocks",
    response_model=list[ModuleContentBlockResponse],
)
def get_admin_module_content_blocks(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    module = db.get(Module, module_id)

    if module is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Module not found.",
        )

    statement = (
        select(ModuleContentBlock)
        .where(ModuleContentBlock.module_id == module_id)
        .order_by(ModuleContentBlock.display_order.asc())
    )

    return db.scalars(statement).all()


# =========================================================
# ADMIN API 3: Get one content block
# Includes unpublished content blocks
# =========================================================
@router.get(
    "/api/admin/content-blocks/{content_block_id}",
    response_model=ModuleContentBlockResponse,
)
def get_admin_content_block(
    content_block_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    content_block = db.get(ModuleContentBlock, content_block_id)

    if content_block is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content block not found.",
        )

    return content_block


# =========================================================
# ADMIN API 4: Update a content block
# =========================================================
@router.patch(
    "/api/admin/content-blocks/{content_block_id}",
    response_model=ModuleContentBlockResponse,
)
def update_module_content_block(
    content_block_id: UUID,
    content_data: ModuleContentBlockUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    content_block = db.get(ModuleContentBlock, content_block_id)

    if content_block is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content block not found.",
        )

    update_data = content_data.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one field must be provided.",
        )

    for field, value in update_data.items():
        setattr(content_block, field, value)

    content_block.updated_by = current_user.id

    try:
        db.commit()
        db.refresh(content_block)

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update content block.",
        )

    return content_block


# =========================================================
# ADMIN API 5: Delete a content block
# =========================================================
@router.delete(
    "/api/admin/content-blocks/{content_block_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_module_content_block(
    content_block_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    content_block = db.get(ModuleContentBlock, content_block_id)

    if content_block is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content block not found.",
        )

    try:
        db.delete(content_block)
        db.commit()

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete content block.",
        )

    return None
