
import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class MockExamCreate(BaseModel):
    mock_attempt: int = Field(default=1, ge=1)
    subject_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    duration_minutes: int = Field(gt=0)
    total_questions: int = Field(gt=0)
    passing_percentage: Decimal = Field(ge=0, le=100)
    is_free: bool = False
    is_published: bool = False


class MockExamUpdate(BaseModel):
    mock_attempt: int | None = Field(default=None, ge=1)
    subject_id: uuid.UUID | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    duration_minutes: int | None = Field(default=None, gt=0)
    total_questions: int | None = Field(default=None, gt=0)
    passing_percentage: Decimal | None = Field(
        default=None,
        ge=0,
        le=100,
    )
    is_free: bool | None = None
    is_published: bool | None = None


class MockExamResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    mock_attempt: int
    subject_id: uuid.UUID
    title: str
    description: str | None
    duration_minutes: int
    total_questions: int
    passing_percentage: Decimal
    is_free: bool
    is_published: bool
    created_by: uuid.UUID | None
    updated_by: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class StudentMockExamResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    mock_attempt: int
    subject_id: uuid.UUID
    title: str
    description: str | None
    duration_minutes: int
    total_questions: int
    passing_percentage: Decimal
    is_free: bool


class MockExamQuestionCreate(BaseModel):
    exam_id: uuid.UUID
    question_id: uuid.UUID
    question_order: int = Field(default=0, ge=0)


class MockExamQuestionUpdate(BaseModel):
    question_order: int = Field(ge=0)


class MockExamQuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    exam_id: uuid.UUID
    question_id: uuid.UUID
    question_order: int
