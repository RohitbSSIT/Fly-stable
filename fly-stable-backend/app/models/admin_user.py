import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class AdminUser(Base):
    """Sign-in identity of an administrator, kept apart from student accounts (``users``).

    ``admin_role`` is empty while an access request is pending; the Super Admin / Admin role rows
    (``super_admins`` / ``admins``) decide whether the account may sign in.
    """

    __tablename__ = "admin_users"
    __table_args__ = (
        CheckConstraint("email = lower(btrim(email))", name="ck_admin_users_email"),
        CheckConstraint(
            "admin_role IS NULL OR admin_role IN ('super_admin', 'sub_admin')", name="ck_admin_users_role"
        ),
        CheckConstraint("status IN ('active', 'inactive', 'suspended')", name="ck_admin_users_status"),
        UniqueConstraint("email", name="uq_admin_users_email"),
        UniqueConstraint("id", "admin_role", name="uq_admin_users_id_role"),
    )

    # Shared with student accounts so role checks such as `user.role != "admin"` keep working.
    role = "admin"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str | None] = mapped_column(String(20))
    password_hash: Mapped[str] = mapped_column(String(255))
    admin_role: Mapped[str | None] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default="active", server_default="active")
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(IST))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(IST), onupdate=lambda: datetime.now(IST)
    )


class AdminRefreshToken(Base):
    """Refresh-token sessions of administrators (students use ``refresh_tokens``)."""

    __tablename__ = "admin_refresh_tokens"
    __table_args__ = (UniqueConstraint("token_hash", name="uq_admin_refresh_tokens_token_hash"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    admin_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("admin_users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    device_info: Mapped[str | None] = mapped_column(Text)
    ip_address: Mapped[str | None] = mapped_column(INET)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(IST))
