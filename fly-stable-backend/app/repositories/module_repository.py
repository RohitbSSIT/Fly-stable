from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.module import Module


class ModuleRepository:
    """Handles database queries and persistence for modules."""

    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, module_id: UUID) -> Module | None:
        return self.db.get(Module, module_id)

    @staticmethod
    def _published_modules(book_id: UUID):
        """Published modules of an active book: what students may see."""
        return (
            select(Module)
            .join(Book, Book.id == Module.book_id)
            .where(
                Module.book_id == book_id,
                Module.is_published.is_(True),
                Book.is_active.is_(True),
            )
        )

    def get_published_module(self, book_id: UUID, module_id: UUID) -> Module | None:
        return self.db.scalar(self._published_modules(book_id).where(Module.id == module_id))

    def get_published_modules(self, book_id: UUID) -> list[Module]:
        statement = self._published_modules(book_id).order_by(Module.display_order, Module.title)
        return list(self.db.scalars(statement).all())

    def get_modules_by_book(self, book_id: UUID) -> list[Module]:
        statement = (
            select(Module)
            .where(Module.book_id == book_id)
            .order_by(Module.display_order, Module.title)
        )
        return list(self.db.scalars(statement).all())

    def add(self, module: Module) -> Module:
        self.db.add(module)
        self.db.flush()
        return module
