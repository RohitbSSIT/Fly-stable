
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class NewsCreate(BaseModel):
    title: str = Field(min_length=1, max_length=250)
    slug: str = Field(min_length=1, max_length=300)
    description: str | None = None
    content: str = Field(min_length=1)
    source_name: str | None = Field(default=None, max_length=150)
    source_url: HttpUrl | None = None
    image_url: HttpUrl | None = None
    category: str | None = Field(default=None, max_length=50)
    published_at: datetime | None = None
    is_featured: bool = False
    status: str = "draft"


class NewsUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=250)
    slug: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = None
    content: str | None = Field(default=None, min_length=1)
    source_name: str | None = Field(default=None, max_length=150)
    source_url: HttpUrl | None = None
    image_url: HttpUrl | None = None
    category: str | None = Field(default=None, max_length=50)
    published_at: datetime | None = None
    is_featured: bool | None = None
    status: str | None = None


class NewsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    slug: str
    description: str | None
    content: str
    source_name: str | None
    source_url: str | None
    image_url: str | None
    category: str | None
    published_at: datetime | None
    is_featured: bool
    status: str
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime
