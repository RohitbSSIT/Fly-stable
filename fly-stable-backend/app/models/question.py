import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base

# Each question belongs to exactly one question set.
SECTION_PRACTICE = "practice"
SECTION_MOCK_EXAM = "mock_exam"


class Question(Base):
    """A question in a subject's bank. The book and the module (chapter) are optional; when set,
    the database keeps the book inside the subject and the module inside the book.

    `section` keeps the MCQ Practice and Mock Exam question sets apart: each section lists,
    draws, edits and deletes only its own questions. A practice question always has a book;
    its chapter is optional (NULL: the question belongs directly to the book)."""

    __tablename__ = "questions"
    __table_args__ = (
        ForeignKeyConstraint(["book_id", "subject_id"], ["books.id", "books.subject_id"], name="fk_questions_book_in_subject"),
        ForeignKeyConstraint(["module_id", "book_id"], ["modules.id", "modules.book_id"], name="fk_questions_module_in_book"),
        CheckConstraint("module_id IS NULL OR book_id IS NOT NULL", name="ck_questions_module_needs_book"),
        CheckConstraint(f"section IN ('{SECTION_PRACTICE}', '{SECTION_MOCK_EXAM}')", name="ck_questions_section"),
        CheckConstraint(
            f"section <> '{SECTION_PRACTICE}' OR book_id IS NOT NULL", name="ck_questions_practice_needs_book"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    section: Mapped[str] = mapped_column(String(20), nullable=False, index=True)

    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)

    book_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True, index=True)

    # NULL: no chapter (a practice question directly in its book, or a mock exam question).
    module_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("modules.id"),
        nullable=True,
        index=True,
    )

    question_text: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    explanation: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    difficulty: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="medium",
    )

    category: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    is_free: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"),
        nullable=True,
    )

    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
