import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base


class ModuleContentBlock(Base):
    """A piece of Library content: in a chapter (module) or directly in a book that has no chapters
    for it. Exactly one of the two is set."""

    __tablename__ = "module_content_blocks"
    __table_args__ = (
        CheckConstraint("(module_id IS NULL) <> (book_id IS NULL)", name="ck_content_blocks_one_parent"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    # NULL for content placed directly in a book (book_id).
    module_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("modules.id"),
        nullable=True,
        index=True,
    )

    # Set only for direct book content (no chapter).
    book_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("books.id"),
        nullable=True,
        index=True,
    )

    content_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    title: Mapped[str | None] = mapped_column(
        String(200),
        nullable=True,
    )

    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    content_text: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    file_url: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    thumbnail_url: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    external_url: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    table_data: Mapped[dict | list | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"),
        nullable=True,
    )

    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
