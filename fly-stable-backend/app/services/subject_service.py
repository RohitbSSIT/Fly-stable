from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.module import Module
from app.models.module_content_block import ModuleContentBlock
from app.models.part import Part
from app.models.question import SECTION_PRACTICE, Question
from app.models.subject import Subject
from app.repositories.subject_repository import SubjectRepository
from app.schemas.subject import SubjectCreate, SubjectUpdate


class SubjectService:
    """Handles business logic for subjects."""

    def __init__(self, db: Session):
        self.db = db
        self.subject_repository = SubjectRepository(db)

    def get_active_subjects(self) -> list[Subject]:
        return self.subject_repository.get_active_subjects()

    def get_active_subject(self, subject_id: UUID) -> Subject:
        subject = self.subject_repository.get_by_id(subject_id)

        if subject is None or not subject.is_active:
            raise LookupError("Subject not found.")

        return subject

    def get_curriculum(self) -> list[dict]:
        """Active subjects with their active books, parts and published modules, in display order.

        Six queries in total, so the Library needs one request instead of one per level. Each book also
        exposes its access setting, whether it has published content of its own (shown when the book
        opens, with or without chapters), and how many active MCQ Practice questions sit directly in it.
        """
        subjects = self.subject_repository.get_active_subjects()
        books = self.db.scalars(
            select(Book)
            .where(Book.subject_id.in_([s.id for s in subjects]), Book.is_active.is_(True))
            .order_by(Book.display_order, Book.name)
        ).all() if subjects else []
        modules = self.db.scalars(
            select(Module)
            .where(Module.book_id.in_([b.id for b in books]), Module.is_published.is_(True))
            .order_by(Module.display_order, Module.title)
        ).all() if books else []

        parts = self.db.scalars(
            select(Part).where(Part.book_id.in_([b.id for b in books])).order_by(Part.display_order, Part.title)
        ).all() if books else []

        book_ids = [b.id for b in books]
        with_content = set(self.db.scalars(
            select(ModuleContentBlock.book_id)
            .where(ModuleContentBlock.book_id.in_(book_ids), ModuleContentBlock.is_published.is_(True))
            .distinct()
        )) if books else set()
        book_questions = dict(self.db.execute(
            select(Question.book_id, func.count())
            .where(
                Question.book_id.in_(book_ids), Question.module_id.is_(None),
                Question.section == SECTION_PRACTICE, Question.is_active.is_(True),
            )
            .group_by(Question.book_id)
        ).all()) if books else {}

        modules_by_book: dict[UUID, list[Module]] = {}
        for module in modules:
            modules_by_book.setdefault(module.book_id, []).append(module)
        parts_by_book: dict[UUID, list[Part]] = {}
        for part in parts:
            parts_by_book.setdefault(part.book_id, []).append(part)
        books_by_subject: dict[UUID, list[dict]] = {}
        for book in books:
            books_by_subject.setdefault(book.subject_id, []).append(
                {
                    "id": book.id,
                    "name": book.name,
                    "description": book.description,
                    "is_free": book.is_free,
                    "parts": parts_by_book.get(book.id, []),
                    "modules": modules_by_book.get(book.id, []),
                    "has_direct_content": book.id in with_content,
                    "direct_practice_questions": book_questions.get(book.id, 0),
                }
            )
        return [
            {
                "id": subject.id,
                "name": subject.name,
                "code": subject.code,
                "description": subject.description,
                "books": books_by_subject.get(subject.id, []),
            }
            for subject in subjects
        ]

    def get_all_subjects(self) -> list[Subject]:
        return self.subject_repository.get_all_subjects()

    def get_admin_subject(self, subject_id: UUID) -> Subject:
        subject = self.subject_repository.get_by_id(subject_id)

        if subject is None:
            raise LookupError("Subject not found.")

        return subject

    def create_subject(
        self,
        subject_data: SubjectCreate,
        current_user_id: UUID,
    ) -> Subject:
        subject = Subject(
            **subject_data.model_dump(),
            created_by=current_user_id,
            updated_by=current_user_id,
        )

        self.subject_repository.add(subject)
        self.db.commit()
        self.db.refresh(subject)

        return subject

    def update_subject(
        self,
        subject_id: UUID,
        subject_data: SubjectUpdate,
        current_user_id: UUID,
    ) -> Subject:
        subject = self.get_admin_subject(subject_id)

        update_data = subject_data.model_dump(exclude_unset=True)

        if not update_data:
            raise ValueError("At least one field must be provided.")

        for field, value in update_data.items():
            setattr(subject, field, value)

        subject.updated_by = current_user_id

        self.db.commit()
        self.db.refresh(subject)

        return subject

    def deactivate_subject(
        self,
        subject_id: UUID,
        current_user_id: UUID,
    ) -> None:
        subject = self.get_admin_subject(subject_id)

        if not subject.is_active:
            raise ValueError("Subject is already inactive.")

        subject.is_active = False
        subject.updated_by = current_user_id

        self.db.commit()
