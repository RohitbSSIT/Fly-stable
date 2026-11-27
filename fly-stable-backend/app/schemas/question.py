import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class QuestionCreate(BaseModel):
    """An MCQ Practice question for a book, optionally in one of that book's chapters.

    `book_id` alone: the question belongs directly to the book. `module_id` (chapter) alone: the
    book is the chapter's book (as before). Both: the chapter must belong to that book.
    """

    book_id: uuid.UUID | None = None
    module_id: uuid.UUID | None = None
    question_text: str = Field(min_length=1)
    explanation: str | None = None
    difficulty: str = Field(default="medium", pattern=r"^(easy|medium|hard)$")
    category: str | None = Field(default=None, max_length=50)
    is_free: bool = False
    is_active: bool = True

    @model_validator(mode="after")
    def _needs_book_or_chapter(self):
        if self.book_id is None and self.module_id is None:
            raise ValueError("Choose a book (the chapter is optional).")
        return self


class QuestionUpdate(BaseModel):
    """Fields left out keep their value. `module_id: null` moves the question out of its chapter,
    directly into its book; a new `book_id` without a chapter moves it to that book's top level."""

    book_id: uuid.UUID | None = None
    module_id: uuid.UUID | None = None
    question_text: str | None = Field(default=None, min_length=1)
    explanation: str | None = None
    difficulty: str | None = Field(
        default=None,
        pattern=r"^(easy|medium|hard)$",
    )
    category: str | None = Field(default=None, max_length=50)
    is_free: bool | None = None
    is_active: bool | None = None


class QuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    # Always "practice" here; Mock Exam questions are managed under /api/admin/subject-mock-exams.
    section: str
    subject_id: uuid.UUID
    # Always set for practice questions.
    book_id: uuid.UUID | None
    # None: the question belongs directly to its book (no chapter).
    module_id: uuid.UUID | None
    question_text: str
    explanation: str | None
    difficulty: str
    category: str | None
    is_free: bool
    is_active: bool
    created_by: uuid.UUID | None
    updated_by: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class QuestionOptionCreate(BaseModel):
    question_id: uuid.UUID
    option_text: str = Field(min_length=1)
    option_key: str = Field(pattern=r"^[A-D]$")
    is_correct: bool = False
    display_order: int = Field(default=0, ge=0)


class QuestionOptionUpdate(BaseModel):
    option_text: str | None = Field(default=None, min_length=1)
    option_key: str | None = Field(default=None, pattern=r"^[A-D]$")
    is_correct: bool | None = None
    display_order: int | None = Field(default=None, ge=0)


class QuestionOptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    question_id: uuid.UUID
    option_text: str
    option_key: str
    is_correct: bool
    display_order: int
