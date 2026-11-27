from uuid import UUID

from sqlalchemy.orm import Session

from app.models.book import Book
from app.repositories.book_repository import BookRepository
from app.schemas.book import BookCreate, BookUpdate
from app.repositories.subject_repository import SubjectRepository


class BookService:
    """Handles book-related business logic."""

    def __init__(self, db: Session):
        self.db = db
        self.book_repository = BookRepository(db)
        self.subject_repository = SubjectRepository(db)

    def list_books(self, subject_id: UUID) -> list[Book]:
        return self.book_repository.list_public_books(subject_id)

    def get_book(self, subject_id: UUID, book_id: UUID) -> Book:
        book = self.book_repository.get_public_book(subject_id, book_id)

        if book is None:
            raise LookupError("Book not found under this subject.")

        return book

    def get_admin_book(self, book_id: UUID) -> Book:
        book = self.book_repository.get_by_id(book_id)

        if book is None:
            raise LookupError("Book not found.")

        return book

    def get_books_by_subject(self, subject_id: UUID) -> list[Book]:
        subject = self.subject_repository.get_by_id(subject_id)

        if subject is None:
            raise LookupError("Subject not found.")

        return self.book_repository.get_by_subject(subject_id)

    def create_book(
        self,
        subject_id: UUID,
        book_data: BookCreate,
        current_user_id: UUID,
    ) -> Book:
        subject = self.subject_repository.get_by_id(subject_id)

        if subject is None:
            raise LookupError("Subject not found.")

        if not subject.is_active:
            raise ValueError("Cannot create a book under an inactive subject.")

        book = Book(
            subject_id=subject_id,
            name=book_data.name,
            description=book_data.description,
            display_order=book_data.display_order,
            is_free=book_data.is_free,
            created_by=current_user_id,
        )

        self.book_repository.add(book)
        self.db.commit()
        self.db.refresh(book)

        return book

    def update_book(
        self,
        book_id: UUID,
        book_data: BookUpdate,
    ) -> Book:
        book = self.get_admin_book(book_id)

        for field, value in book_data.model_dump(exclude_unset=True).items():
            setattr(book, field, value)

        self.db.commit()
        self.db.refresh(book)

        return book

    def deactivate_book(self, book_id: UUID) -> None:
        book = self.get_admin_book(book_id)
        book.is_active = False
        self.db.commit()
