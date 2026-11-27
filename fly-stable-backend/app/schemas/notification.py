from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_type: str
    title: str
    message: str
    entity_type: str
    entity_id: UUID
    student_id: UUID | None
    metadata: dict = Field(validation_alias="event_metadata")
    created_at: datetime
    read_at: datetime | None

    @computed_field
    @property
    def is_read(self) -> bool:
        return self.read_at is not None


class UnreadCountResponse(BaseModel):
    unread_count: int


class MarkAllReadResponse(BaseModel):
    marked_read: int
