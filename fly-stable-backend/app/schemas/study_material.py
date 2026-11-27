from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class StudyMaterialCreate(BaseModel):
    # module_id comes from the URL: /api/admin/modules/{module_id}/study-materials
    title: str
    description: str | None = None
    content_text: str | None = None
    content_type: str
    file_url: str | None = None
    thumbnail_url: str | None = None
    display_order: int = 0
    is_free: bool = False
    is_published: bool = False


class StudyMaterialUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    content_text: str | None = None
    content_type: str | None = None
    file_url: str | None = None
    thumbnail_url: str | None = None
    display_order: int | None = None
    is_free: bool | None = None
    is_published: bool | None = None


class StudyMaterialResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    module_id: UUID
    title: str
    description: str | None
    content_text: str | None
    content_type: str
    file_url: str | None
    thumbnail_url: str | None
    display_order: int
    is_free: bool
    is_published: bool
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime
