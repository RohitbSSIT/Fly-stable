"""Subject-wise mock exams: configuration, random question sets, attempts, results and review."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# ------------------------------------------------------------------ student


class MockExamBookOption(BaseModel):
    """A book a per-book subject (Technical Subject) can be examined on."""

    book_id: UUID
    book_name: str
    available_questions: int
    can_start: bool


class MockExamSubjectResponse(BaseModel):
    subject_id: UUID
    subject_name: str
    subject_code: str
    per_book: bool
    total_questions: int
    duration_minutes: int
    # Eligible questions in the whole subject; for per-book subjects see `books`.
    available_questions: int
    can_start: bool
    books: list[MockExamBookOption] = Field(default_factory=list)


class MockExamStart(BaseModel):
    subject_id: UUID
    book_id: UUID | None = None


class MockExamAttemptResponse(BaseModel):
    """An attempt; the result fields stay empty until it is finalized."""

    id: UUID
    subject_id: UUID
    subject_name: str
    book_id: UUID | None
    book_name: str | None
    total_questions: int
    duration_minutes: int
    status: Literal["in_progress", "submitted", "expired"]
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None
    # The server's clock, so the page can correct its countdown for a skewed device clock.
    server_time: datetime
    answered_questions: int
    correct_answers: int | None = None
    incorrect_answers: int | None = None
    unanswered_questions: int | None = None
    percentage: Decimal | None = None
    time_taken_seconds: int | None = None


class MockExamOptionResponse(BaseModel):
    id: UUID
    # A-D by the position the student sees (options are shuffled per attempt).
    label: str
    option_text: str


class MockExamPaperQuestion(BaseModel):
    """A question during the exam: no answer key and no explanation."""

    question_id: UUID
    question_order: int
    question_text: str
    options: list[MockExamOptionResponse]
    selected_option_id: UUID | None


class MockExamAnswer(BaseModel):
    question_id: UUID
    # None clears the answer.
    selected_option_id: UUID | None


class MockExamAnswerResponse(BaseModel):
    question_id: UUID
    selected_option_id: UUID | None
    answered_at: datetime | None


class MockExamSubmit(BaseModel):
    # Answers not saved yet (sent with the submission, used only while time remains).
    answers: list[MockExamAnswer] = Field(default_factory=list, max_length=500)


class MockExamReviewQuestion(BaseModel):
    question_id: UUID
    question_order: int
    question_text: str
    options: list[MockExamOptionResponse]
    selected_option_id: UUID | None
    correct_option_id: UUID | None
    status: Literal["correct", "incorrect", "not_attempted"]
    explanation: str | None


# ------------------------------------------------------------------ admin


class MockExamBookBank(BaseModel):
    book_id: UUID
    book_name: str
    is_active: bool
    available_questions: int


class MockExamConfigurationResponse(BaseModel):
    subject_id: UUID
    subject_name: str
    subject_code: str
    subject_is_active: bool
    # False: the subject has no saved configuration yet; the values shown are the defaults.
    configured: bool
    per_book: bool
    total_questions: int
    duration_minutes: int
    is_active: bool
    # Eligible questions of the whole subject, and how many of them have no book.
    available_questions: int
    questions_without_book: int
    books: list[MockExamBookBank]
    updated_at: datetime | None


class MockExamConfigurationUpdate(BaseModel):
    per_book: bool
    total_questions: int = Field(ge=1, le=500)
    duration_minutes: int = Field(ge=1, le=600)
    is_active: bool = True


class MockExamOptionInput(BaseModel):
    option_text: str = Field(min_length=1, max_length=2000)
    is_correct: bool = False

    @field_validator("option_text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Option text cannot be blank.")
        return value.strip()


class MockExamQuestionInput(BaseModel):
    subject_id: UUID
    # Optional. When given, the book must be in the subject and the chapter in the book.
    book_id: UUID | None = None
    module_id: UUID | None = None
    question_text: str = Field(min_length=1, max_length=5000)
    explanation: str | None = Field(default=None, max_length=5000)
    difficulty: str = Field(default="medium", pattern=r"^(easy|medium|hard)$")
    is_free: bool = False
    is_active: bool = True
    options: list[MockExamOptionInput] = Field(min_length=2, max_length=4)

    @field_validator("question_text")
    @classmethod
    def text_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Question text cannot be blank.")
        return value.strip()

    @field_validator("explanation")
    @classmethod
    def explanation_or_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def exactly_one_correct(self) -> "MockExamQuestionInput":
        if sum(option.is_correct for option in self.options) != 1:
            raise ValueError("Mark exactly one option as the correct answer.")
        if len({option.option_text.lower() for option in self.options}) != len(self.options):
            raise ValueError("Options must be different from each other.")
        return self


class MockExamAdminOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    option_key: str
    option_text: str
    is_correct: bool
    display_order: int


class MockExamAdminQuestion(BaseModel):
    id: UUID
    subject_id: UUID
    subject_name: str
    book_id: UUID | None
    book_name: str | None
    module_id: UUID | None
    module_title: str | None
    question_text: str
    explanation: str | None
    difficulty: str
    is_free: bool
    is_active: bool
    # Counts toward the mock exam bank (active, published chapter, one correct option).
    eligible: bool
    options: list[MockExamAdminOption]
    created_at: datetime
    updated_at: datetime


class MockExamAdminQuestionList(BaseModel):
    items: list[MockExamAdminQuestion]
    total: int


class MockExamQuestionDeleteResponse(BaseModel):
    result: Literal["deleted", "deactivated"]
    detail: str
