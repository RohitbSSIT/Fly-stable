"""Add a student inbox, creation retry keys, and application review status."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB


revision = "d37cbca84f22"
down_revision = "a6cb83b915df"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "student_notifications",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("recipient_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("occurrence_id", sa.Uuid(), nullable=False),
        sa.Column("metadata", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("read_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint(
            "recipient_id", "event_type", "entity_type", "entity_id", "occurrence_id",
            name="uq_student_notification_event",
        ),
    )
    op.create_index("ix_student_notifications_recipient_created", "student_notifications", ["recipient_id", "created_at"])
    op.create_index(
        "ix_student_notifications_unread", "student_notifications", ["recipient_id"],
        postgresql_where=sa.text("read_at IS NULL"),
    )
    op.create_index(
        "ix_student_notifications_recipient_event", "student_notifications", ["recipient_id", "event_type"],
    )
    op.create_index("ix_student_notifications_entity", "student_notifications", ["entity_type", "entity_id"])
    op.create_index("ix_admin_notifications_entity", "admin_notifications", ["entity_type", "entity_id"])
    op.create_table(
        "student_request_keys",
        sa.Column("student_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("operation", sa.String(30), primary_key=True),
        sa.Column("key", sa.Uuid(), primary_key=True),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("resource_id", sa.Uuid(), nullable=False),
    )
    op.add_column("student_profiles", sa.Column("application_status", sa.String(20)))
    op.add_column("student_profiles", sa.Column("application_reviewed_at", sa.DateTime(timezone=True)))
    op.add_column("student_profiles", sa.Column("application_reviewer_id", sa.Uuid()))
    op.create_foreign_key(
        "student_profiles_application_reviewer_id_fkey", "student_profiles", "admin_users",
        ["application_reviewer_id"], ["id"],
    )
    op.create_check_constraint(
        "ck_student_profiles_application_review", "student_profiles",
        "(application_status IS NULL AND application_reviewed_at IS NULL AND application_reviewer_id IS NULL) OR "
        "(application_status IS NOT NULL AND application_status IN ('approved', 'rejected') "
        "AND application_reviewed_at IS NOT NULL AND application_reviewer_id IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_student_profiles_application_review", "student_profiles", type_="check")
    op.drop_column("student_profiles", "application_reviewer_id")
    op.drop_column("student_profiles", "application_reviewed_at")
    op.drop_column("student_profiles", "application_status")
    op.drop_table("student_request_keys")
    op.drop_index("ix_admin_notifications_entity", table_name="admin_notifications")
    op.drop_table("student_notifications")
