from uuid import UUID

from sqlalchemy.orm import Session

from app.models.module import Module
from app.models.part import Part
from app.repositories.book_repository import BookRepository
from app.repositories.module_repository import ModuleRepository
from app.repositories.subject_repository import SubjectRepository
from app.schemas.module import ModuleCreate, ModuleUpdate


class ModuleService:
    """Handles module-related business logic."""

    def __init__(self, db: Session):
        self.db = db
        self.module_repository = ModuleRepository(db)
        self.book_repository = BookRepository(db)
        self.subject_repository = SubjectRepository(db)

    def list_published_modules(self, book_id: UUID) -> list[Module]:
        return self.module_repository.get_published_modules(book_id)

    def get_published_module(self, book_id: UUID, module_id: UUID) -> Module:
        module = self.module_repository.get_published_module(book_id, module_id)

        if module is None:
            raise LookupError("Module not found.")

        return module

    def get_admin_modules_by_book(
        self,
        book_id: UUID,
    ) -> list[Module]:
        book = self.book_repository.get_by_id(book_id)

        if book is None:
            raise LookupError("Book not found.")

        return self.module_repository.get_modules_by_book(book_id)

    def get_admin_module(self, module_id: UUID) -> Module:
        module = self.module_repository.get_by_id(module_id)

        if module is None:
            raise LookupError("Module not found.")

        return module

    def _validate_active_book_and_subject(self, book_id: UUID):
        book = self.book_repository.get_by_id(book_id)

        if book is None:
            raise LookupError("Book not found.")

        if not book.is_active:
            raise ValueError(
                "Cannot create or publish a module under an inactive book."
            )

        subject = self.subject_repository.get_by_id(book.subject_id)

        if subject is None or not subject.is_active:
            raise ValueError(
                "Cannot create or publish a module under an inactive subject."
            )

        return book

    def _validate_part(self, book_id: UUID, part_id: UUID | None) -> None:
        """A module's part, when given, must be one of its own book's parts."""
        if part_id is not None:
            part = self.db.get(Part, part_id)
            if part is None or part.book_id != book_id:
                raise ValueError("The selected part does not belong to this book.")

    def create_module(
        self,
        book_id: UUID,
        module_data: ModuleCreate,
        current_user_id: UUID,
    ) -> Module:
        self._validate_active_book_and_subject(book_id)
        self._validate_part(book_id, module_data.part_id)

        module = Module(
            book_id=book_id,
            created_by=current_user_id,
            updated_by=current_user_id,
            **module_data.model_dump(),
        )

        self.module_repository.add(module)
        self.db.commit()
        self.db.refresh(module)

        return module

    def update_module(
        self,
        module_id: UUID,
        module_data: ModuleUpdate,
        current_user_id: UUID,
    ) -> Module:
        module = self.get_admin_module(module_id)

        updates = module_data.model_dump(exclude_unset=True)

        if not updates:
            raise ValueError("At least one field must be provided.")

        if updates.get("is_published") is True:
            self._validate_active_book_and_subject(module.book_id)
        if "part_id" in updates:
            self._validate_part(module.book_id, updates["part_id"])

        for field, value in updates.items():
            setattr(module, field, value)

        module.updated_by = current_user_id

        self.db.commit()
        self.db.refresh(module)

        return module

    def unpublish_module(
        self,
        module_id: UUID,
        current_user_id: UUID,
    ) -> None:
        module = self.get_admin_module(module_id)

        module.is_published = False
        module.updated_by = current_user_id

        self.db.commit()
