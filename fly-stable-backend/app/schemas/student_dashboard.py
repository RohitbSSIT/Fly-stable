from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.schemas.subscription import SubscriptionResponse


class DashboardStudent(BaseModel):
    id: UUID
    name: str
    student_id: str | None
    profile_photo: str | None
    aviation_goal: str | None


class DashboardOverview(BaseModel):
    student: DashboardStudent
    current_subscription: SubscriptionResponse | None
    chapters_completed: int
    total_chapters: int
    practice_accuracy: float | None
    mock_exams_taken: int
    best_exam_score: float | None


class DashboardSubject(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    code: str


class ContinueLearning(BaseModel):
    subject: DashboardSubject
    book_id: UUID
    book_name: str
    chapter_id: UUID
    chapter_title: str
    last_accessed_at: datetime
    status: Literal["started", "completed"]
    progress_percentage: float
    is_completed: bool


class SyllabusProgress(BaseModel):
    subject: DashboardSubject
    total_chapters: int
    completed_chapters: int
    remaining_chapters: int
    progress_percentage: float


class RecentMockExam(BaseModel):
    exam_name: str
    attempt_id: UUID
    attempt_date: datetime
    obtained_marks: int | None
    total_marks: int | None
    accuracy: float | None
    score_percentage: float | None
    status: str
    is_completed: bool


class UpcomingExam(BaseModel):
    id: UUID
    exam_name: str
    subject: DashboardSubject
    scheduled_at: datetime
    scheduled_date: date
    scheduled_time: time
    status: str


class AnswerTotals(BaseModel):
    mcqs_attempted: int
    correct_answers: int
    incorrect_answers: int
    accuracy: float | None


class SubjectPerformance(AnswerTotals):
    subject_id: UUID
    subject_name: str


class PerformanceDay(AnswerTotals):
    date: date


class DashboardPerformance(BaseModel):
    overall_accuracy: float | None
    mcqs_attempted: int
    correct_answers: int
    incorrect_answers: int
    subjects: list[SubjectPerformance]
    strongest_subject: SubjectPerformance | None
    weak_subjects: list[SubjectPerformance]
    history: list[PerformanceDay]
