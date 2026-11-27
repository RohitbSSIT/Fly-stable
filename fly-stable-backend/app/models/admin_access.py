import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, String, Text, UniqueConstraint, false, func, text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class SuperAdmin(Base):
    __tablename__ = "super_admins"
    __table_args__ = (
        CheckConstraint("role = 'super_admin'", name="ck_super_admins_role"),
        ForeignKeyConstraint(
            ["user_id", "role"], ["admin_users.id", "admin_users.admin_role"], name="fk_super_admins_identity",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    role: Mapped[str] = mapped_column(String(30), server_default="super_admin")
    is_active: Mapped[bool] = mapped_column(server_default=false())


class Admin(Base):
    __tablename__ = "admins"
    __table_args__ = (
        CheckConstraint("role = 'sub_admin'", name="ck_admins_role"),
        ForeignKeyConstraint(
            ["user_id", "role"], ["admin_users.id", "admin_users.admin_role"], name="fk_admins_identity",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    role: Mapped[str] = mapped_column(String(30), server_default="sub_admin")
    is_active: Mapped[bool] = mapped_column(server_default=false())


class AdminAccessRequest(Base):
    __tablename__ = "admin_access_requests"
    __table_args__ = (
        CheckConstraint("status IN ('Pending', 'Approved', 'Rejected')", name="ck_admin_request_status"),
        CheckConstraint("email = lower(btrim(email))", name="ck_admin_request_email"),
        CheckConstraint(
            "(status = 'Pending' AND reviewer_id IS NULL AND reviewed_at IS NULL) OR "
            "(status <> 'Pending' AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="ck_admin_request_review",
        ),
        CheckConstraint("(status = 'Approved') = (admin_account_id IS NOT NULL)", name="ck_admin_request_account"),
        Index("uq_admin_requests_pending_email", "email", unique=True, postgresql_where=text("status = 'Pending'")),
        Index("ix_admin_requests_status_submitted", "status", "submitted_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(20), server_default="Pending")
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("super_admins.id", name="fk_admin_request_reviewer")
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    admin_account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admins.id", name="fk_admin_request_admin"), unique=True
    )
    applicant_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("admin_users.id"), unique=True)
    phone: Mapped[str | None] = mapped_column(String(20))
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminNotification(Base):
    __tablename__ = "admin_notifications"
    __table_args__ = (
        Index("ix_admin_notifications_recipient_created", "recipient_id", "created_at"),
        Index(
            "ix_admin_notifications_unread", "recipient_id",
            postgresql_where=text("read_at IS NULL"),
        ),
        Index("ix_admin_notifications_event_type", "event_type"),
        Index("ix_admin_notifications_entity", "entity_type", "entity_id"),
        UniqueConstraint("recipient_id", "event_type", "entity_type", "entity_id", name="uq_admin_notification_event"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    recipient_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("admin_users.id", name="fk_admin_notification_recipient")
    )
    request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("admin_access_requests.id"))
    event_type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(150))
    message: Mapped[str] = mapped_column(Text)
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[uuid.UUID]
    student_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    event_metadata: Mapped[dict] = mapped_column("metadata", JSONB, server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    request: Mapped[AdminAccessRequest | None] = relationship()
