"""Add admin accounts, access requests, and scoped refresh sessions."""

from alembic import op
import sqlalchemy as sa


revision = "ba71e8f6db32"
down_revision = "c868e83f598f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("users", "phone", existing_type=sa.String(20), nullable=True)
    op.create_check_constraint("ck_users_student_phone", "users", "role <> 'student' OR phone IS NOT NULL")
    op.add_column(
        "refresh_tokens", sa.Column("session_scope", sa.String(10), nullable=False, server_default="student")
    )
    op.create_check_constraint(
        "ck_refresh_tokens_session_scope", "refresh_tokens", "session_scope IN ('student', 'admin')"
    )
    op.create_table(
        "admin_accounts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False, unique=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("role", sa.String(30), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("role IN ('super_admin', 'sub_admin')", name="ck_admin_account_role"),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_admin_account_email"),
    )
    # Keep each existing administrator's authentication identity and password.
    op.execute(
        """
        INSERT INTO admin_accounts (id, user_id, email, role, is_active)
        SELECT id, id, lower(btrim(email)), 'super_admin', status = 'active'
        FROM users WHERE role = 'admin'
        """
    )
    op.create_table(
        "admin_access_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="Pending"),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("reviewer_id", sa.Uuid(), sa.ForeignKey("admin_accounts.id")),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("admin_account_id", sa.Uuid(), sa.ForeignKey("admin_accounts.id"), unique=True),
        sa.CheckConstraint("status IN ('Pending', 'Approved', 'Rejected')", name="ck_admin_request_status"),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_admin_request_email"),
        sa.CheckConstraint(
            "(status = 'Pending' AND reviewer_id IS NULL AND reviewed_at IS NULL) OR "
            "(status <> 'Pending' AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="ck_admin_request_review",
        ),
        sa.CheckConstraint("(status = 'Approved') = (admin_account_id IS NOT NULL)", name="ck_admin_request_account"),
    )
    op.create_index(
        "uq_admin_requests_pending_email", "admin_access_requests", ["email"],
        unique=True, postgresql_where=sa.text("status = 'Pending'"),
    )
    op.create_index(
        "ix_admin_requests_status_submitted", "admin_access_requests", ["status", "submitted_at"]
    )
    op.create_table(
        "admin_notifications",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("recipient_id", sa.Uuid(), sa.ForeignKey("admin_accounts.id"), nullable=False),
        sa.Column("request_id", sa.Uuid(), sa.ForeignKey("admin_access_requests.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("read_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_admin_notifications_recipient_created", "admin_notifications", ["recipient_id", "created_at"])
    op.create_index(
        "ix_admin_notifications_unread", "admin_notifications", ["recipient_id"],
        postgresql_where=sa.text("read_at IS NULL"),
    )
    op.create_index(
        "uq_admin_notification_recipient_request", "admin_notifications",
        ["recipient_id", "request_id"], unique=True,
    )


def downgrade() -> None:
    # An older release gives every users.role='admin' identity full access.
    # Refuse to discard review data or accidentally elevate Sub Admin accounts.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM admin_access_requests)
                OR EXISTS (SELECT 1 FROM admin_accounts WHERE role = 'sub_admin')
            THEN
                RAISE EXCEPTION 'Cannot downgrade after admin access requests or Sub Admin accounts exist';
            END IF;
        END
        $$
        """
    )
    op.drop_table("admin_notifications")
    op.drop_table("admin_access_requests")
    op.drop_table("admin_accounts")
    op.execute("DELETE FROM refresh_tokens WHERE session_scope = 'admin'")
    op.drop_constraint("ck_refresh_tokens_session_scope", "refresh_tokens", type_="check")
    op.drop_column("refresh_tokens", "session_scope")
    op.drop_constraint("ck_users_student_phone", "users", type_="check")
    op.alter_column("users", "phone", existing_type=sa.String(20), nullable=False)
