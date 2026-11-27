from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.exam_attempt import AttemptOptionResponse


class PracticeQuestionResponse(BaseModel):
    """A practice question without its answer key."""

    id: UUID
    question_text: str
    difficulty: str
    category: str | None
    is_free: bool
    options: list[AttemptOptionResponse]


class PracticeAnswerCreate(BaseModel):
    question_id: UUID
    selected_option_id: UUID


class PracticeFeedbackResponse(BaseModel):
    question_id: UUID
    selected_option_id: UUID
    is_correct: bool
    correct_option_id: UUID | None
    explanation: str | None


class PracticeAnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    question_id: UUID
    selected_option_id: UUID | None
    is_correct: bool
    answered_at: datetime


class PracticeSummaryResponse(BaseModel):
    module_id: UUID
    available_questions: int
    attempted_questions: int
    answers: int
    correct_answers: int


class ExamResultSummary(BaseModel):
    attempt_id: UUID
    exam_title: str
    subject_name: str
    score: int | None
    percentage: Decimal | None
    is_passed: bool | None
    submitted_at: datetime


class SubjectPerformance(BaseModel):
    subject_id: UUID
    subject_name: str
    practice_answers: int
    practice_correct: int
    modules_completed: int


class PerformanceResponse(BaseModel):
    exams: list[ExamResultSummary]
    subjects: list[SubjectPerformance]


class StudyProgressUpdate(BaseModel):
    status: Literal["started", "completed"] = Field(default="started")


class StudyProgressResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    module_id: UUID
    status: str
    started_at: datetime
    completed_at: datetime | None
    last_accessed_at: datetime
