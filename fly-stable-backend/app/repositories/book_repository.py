from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.subject import Subject


class BookRepository:
    """Handles database operations for books."""

    def __init__(self, db: Session):
        self.db = db

    @staticmethod
    def _public_books(subject_id: UUID):
        """Active books of an active subject: what students may see."""
        return (
            select(Book)
            .join(Subject, Subject.id == Book.subject_id)
            .where(
                Book.subject_id == subject_id,
                Book.is_active.is_(True),
                Subject.is_active.is_(True),
            )
        )

    def list_public_books(self, subject_id: UUID) -> list[Book]:
        statement = self._public_books(subject_id).order_by(Book.display_order, Book.name)
        return list(self.db.scalars(statement).all())

    def get_public_book(self, subject_id: UUID, book_id: UUID) -> Book | None:
        return self.db.scalar(self._public_books(subject_id).where(Book.id == book_id))

    def get_by_id(self, book_id: UUID) -> Book | None:
        return self.db.get(Book, book_id)

    def get_by_subject(self, subject_id: UUID) -> list[Book]:
        """Every book of the subject, inactive ones last (admins can re-activate them)."""
        statement = (
            select(Book)
            .where(Book.subject_id == subject_id)
            .order_by(Book.is_active.desc(), Book.display_order, Book.name)
        )
        return list(self.db.scalars(statement).all())

    def add(self, book: Book) -> Book:
        self.db.add(book)
        self.db.flush()
        return book
