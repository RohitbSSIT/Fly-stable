from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ModuleCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str | None = None
    display_order: int = Field(default=0, ge=0)
    is_free: bool = False
    is_published: bool = False
    # Optional part of the same book; None puts the module directly under the book.
    part_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        value = value.strip()

        if len(value) < 2:
            raise ValueError("Module title must contain at least 2 characters.")

        return value

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()
        return value or None


class ModuleUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = None
    display_order: int | None = Field(default=None, ge=0)
    is_free: bool | None = None
    is_published: bool | None = None
    # Send null to move the module directly under its book.
    part_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()

        if len(value) < 2:
            raise ValueError("Module title must contain at least 2 characters.")

        return value


class ModuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    book_id: UUID
    part_id: UUID | None
    title: str
    description: str | None
    display_order: int
    is_free: bool
    is_published: bool
    created_at: datetime
    updated_at: datetime
