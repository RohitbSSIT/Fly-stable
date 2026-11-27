from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SubjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    code: str = Field(min_length=2, max_length=50)
    description: str | None = None
    display_order: int = Field(default=0, ge=0)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        value = value.strip()

        if len(value) < 2:
            raise ValueError("Subject name must contain at least 2 characters.")

        return value

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()
        return value or None


class SubjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    code: str | None = Field(default=None, min_length=2, max_length=50)
    description: str | None = None
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()

        if len(value) < 2:
            raise ValueError("Subject name must contain at least 2 characters.")

        return value

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str | None) -> str | None:
        if value is None:
            return None

        return value.strip().upper()


class SubjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    code: str
    description: str | None
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class CurriculumModule(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str | None
    is_free: bool
    # The module's part; None: directly under its book.
    part_id: UUID | None


class CurriculumPart(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str


class CurriculumBook(BaseModel):
    id: UUID
    name: str
    description: str | None
    is_free: bool
    # Optional groups of the book's modules (empty: modules sit directly under the book).
    parts: list[CurriculumPart]
    modules: list[CurriculumModule]
    # Published content placed directly in the book (shown when the book opens; chapters are optional).
    has_direct_content: bool = False
    # Active MCQ Practice questions placed directly in the book (no chapter).
    direct_practice_questions: int = 0


class CurriculumSubject(BaseModel):
    id: UUID
    name: str
    code: str
    description: str | None
    books: list[CurriculumBook]
