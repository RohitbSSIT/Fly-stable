from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class StudentNotification(Base):
    __tablename__ = "student_notifications"
    __table_args__ = (
        UniqueConstraint(
            "recipient_id", "event_type", "entity_type", "entity_id", "occurrence_id",
            name="uq_student_notification_event",
        ),
        Index("ix_student_notifications_recipient_created", "recipient_id", "created_at"),
        Index("ix_student_notifications_unread", "recipient_id", postgresql_where=text("read_at IS NULL")),
        Index("ix_student_notifications_recipient_event", "recipient_id", "event_type"),
        Index("ix_student_notifications_entity", "entity_type", "entity_id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    recipient_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    event_type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(150))
    message: Mapped[str] = mapped_column(Text)
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[UUID]
    occurrence_id: Mapped[UUID]
    event_metadata: Mapped[dict] = mapped_column("metadata", JSONB, server_default=text("'{}'::jsonb"))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def student_id(self) -> UUID:
        return self.recipient_id
