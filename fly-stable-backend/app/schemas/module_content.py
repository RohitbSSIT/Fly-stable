from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict


from enum import Enum


class ContentType(str, Enum):
    TEXT = "text"
    IMAGE = "image"
    VIDEO = "video"
    PDF = "pdf"
    TABLE = "table"


class ModuleContentBlockCreate(BaseModel):
    content_type: ContentType
    title: str | None = None
    description: str | None = None
    content_text: str | None = None
    file_url: str | None = None
    thumbnail_url: str | None = None
    external_url: str | None = None
    table_data: dict[str, Any] | list[Any] | None = None
    display_order: int = 0
    is_published: bool = False


class ModuleContentBlockUpdate(BaseModel):
    content_type: ContentType | None = None
    title: str | None = None
    description: str | None = None
    content_text: str | None = None
    file_url: str | None = None
    thumbnail_url: str | None = None
    external_url: str | None = None
    table_data: dict[str, Any] | list[Any] | None = None
    display_order: int | None = None
    is_published: bool | None = None


class ModuleContentBlockResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    # Exactly one is set: the chapter (module) the content is in, or the book for direct book content.
    module_id: UUID | None
    book_id: UUID | None = None
    content_type: ContentType
    title: str | None
    description: str | None
    content_text: str | None
    file_url: str | None
    thumbnail_url: str | None
    external_url: str | None
    table_data: dict[str, Any] | list[Any] | None
    display_order: int
    is_published: bool
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime
