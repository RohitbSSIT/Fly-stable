
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ExamAttemptStart(BaseModel):
    exam_id: UUID


class ExamAttemptSubmit(BaseModel):
    # Maps question ID to selected option ID.
    answers: dict[UUID, UUID] = Field(default_factory=dict)


class ExamAttemptResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    exam_id: UUID
    student_id: UUID
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None
    score: int | None
    percentage: Decimal | None
    status: str
    is_passed: bool | None
    created_at: datetime


class ExamAnswerCreate(BaseModel):
    question_id: UUID
    selected_option_id: UUID


class ExamAnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    attempt_id: UUID
    question_id: UUID
    selected_option_id: UUID


class ExamAnswerListResponse(BaseModel):
    answers: list[ExamAnswerResponse]


class AttemptOptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    option_key: str
    option_text: str


class AttemptQuestionResponse(BaseModel):
    """A question as the student sees it; the answer key is filled in only after submission."""

    question_id: UUID
    question_order: int
    question_text: str
    options: list[AttemptOptionResponse]
    selected_option_id: UUID | None = None
    correct_option_id: UUID | None = None
    is_correct: bool | None = None
    explanation: str | None = None
