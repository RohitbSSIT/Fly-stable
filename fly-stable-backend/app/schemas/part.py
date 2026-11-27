from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PartCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    display_order: int = Field(default=0, ge=0)

    @field_validator("title")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Part title cannot be blank.")
        return value.strip()


class PartUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    display_order: int | None = Field(default=None, ge=0)

    @field_validator("title")
    @classmethod
    def not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Part title cannot be blank.")
        return value.strip() if value else value


class PartResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    book_id: UUID
    title: str
    display_order: int
