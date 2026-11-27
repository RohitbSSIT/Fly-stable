from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db
from app.models.user import User
from app.schemas.book import BookCreate, BookResponse, BookUpdate
from app.services.book_service import BookService

router = APIRouter(tags=["Books"])


# Public: List books
@router.get(
    "/api/subjects/{subject_id}/books",
    response_model=list[BookResponse],
)
def list_books(
    subject_id: UUID,
    db: Session = Depends(get_db),
):
    service = BookService(db)
    return service.list_books(subject_id)


# Public: Get one book under a subject
@router.get(
    "/api/subjects/{subject_id}/books/{book_id}",
    response_model=BookResponse,
)
def get_book(
    subject_id: UUID,
    book_id: UUID,
    db: Session = Depends(get_db),
):
    service = BookService(db)

    try:
        return service.get_book(subject_id, book_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# Admin: Create a book under a subject
@router.post(
    "/api/admin/subjects/{subject_id}/books",
    response_model=BookResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_book(
    subject_id: UUID,
    book_data: BookCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = BookService(db)

    try:
        return service.create_book(
            subject_id=subject_id,
            book_data=book_data,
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
            detail="Could not create the book.",
        ) from error


# Admin: List all books (active first) belonging to a subject
@router.get(
    "/api/admin/subjects/{subject_id}/books",
    response_model=list[BookResponse],
)
def get_books_by_subject(
    subject_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = BookService(db)

    try:
        return service.get_books_by_subject(subject_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# Admin: Get one book, including inactive books
@router.get(
    "/api/admin/books/{book_id}",
    response_model=BookResponse,
)
def get_admin_book(
    book_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = BookService(db)

    try:
        return service.get_admin_book(book_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


# Admin: Update a book
@router.put("/api/admin/books/{book_id}", response_model=BookResponse)
def update_book(
    book_id: UUID,
    book_data: BookUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = BookService(db)

    try:
        return service.update_book(book_id, book_data)
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not update the book.",
        ) from error


# Admin: Deactivate a book
@router.delete("/api/admin/books/{book_id}")
def deactivate_book(
    book_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    service = BookService(db)

    try:
        service.deactivate_book(book_id)
    except LookupError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not deactivate the book.",
        ) from error

    return {"message": "Book deactivated successfully."}
