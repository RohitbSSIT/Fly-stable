from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class BookCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str | None = None
    display_order: int = Field(default=0, ge=0)
    is_free: bool = False

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        value = value.strip()

        if len(value) < 2:
            raise ValueError("Book name must contain at least 2 characters.")

        return value

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()
        return value or None


class BookUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = None
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    is_free: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()

        if len(value) < 2:
            raise ValueError("Book name must contain at least 2 characters.")

        return value


class BookResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    subject_id: UUID
    name: str
    description: str | None
    display_order: int
    is_active: bool
    is_free: bool
    created_at: datetime
    updated_at: datetime
