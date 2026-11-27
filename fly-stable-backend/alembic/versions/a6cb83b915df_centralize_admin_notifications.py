"""Extend the admin inbox to include business events."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


revision = "a6cb83b915df"
down_revision = "14590fa20dad"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("fk_admin_notification_recipient", "admin_notifications", type_="foreignkey")
    op.drop_index("uq_admin_notification_recipient_request", table_name="admin_notifications")
    op.alter_column("admin_notifications", "request_id", existing_type=sa.Uuid(), nullable=True)
    fields = (
        ("event_type", sa.String(40)),
        ("title", sa.String(150)),
        ("message", sa.Text()),
        ("entity_type", sa.String(40)),
        ("entity_id", sa.Uuid()),
    )
    for name, type_ in fields:
        op.add_column("admin_notifications", sa.Column(name, type_))
    op.add_column("admin_notifications", sa.Column("student_id", sa.Uuid()))
    op.add_column(
        "admin_notifications", sa.Column("metadata", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb"))
    )
    op.execute("""
        UPDATE admin_notifications n
        SET recipient_id = s.user_id, event_type = 'ADMIN_ACCESS_REQUEST_CREATED',
            title = 'New admin access request', message = 'An administrator has requested access.',
            entity_type = 'admin_access_request', entity_id = n.request_id
        FROM super_admins s WHERE s.id = n.recipient_id
    """)
    for name, type_ in fields:
        op.alter_column("admin_notifications", name, existing_type=type_, nullable=False)
    op.create_foreign_key(
        "fk_admin_notification_recipient", "admin_notifications", "admin_users", ["recipient_id"], ["id"]
    )
    op.create_foreign_key(
        "admin_notifications_student_id_fkey", "admin_notifications", "users", ["student_id"], ["id"],
        ondelete="SET NULL",
    )
    op.create_unique_constraint(
        "uq_admin_notification_event", "admin_notifications", ["recipient_id", "event_type", "entity_type", "entity_id"]
    )
    op.create_index("ix_admin_notifications_event_type", "admin_notifications", ["event_type"])


def downgrade() -> None:
    # The previous inbox could only represent Super Admin access-request notifications.
    op.execute("DELETE FROM admin_notifications WHERE request_id IS NULL")
    op.drop_index("ix_admin_notifications_event_type", table_name="admin_notifications")
    op.drop_constraint("uq_admin_notification_event", "admin_notifications", type_="unique")
    op.drop_constraint("fk_admin_notification_recipient", "admin_notifications", type_="foreignkey")
    op.execute("""
        UPDATE admin_notifications n SET recipient_id = s.id
        FROM super_admins s WHERE n.recipient_id = s.user_id
    """)
    op.create_foreign_key(
        "fk_admin_notification_recipient", "admin_notifications", "super_admins", ["recipient_id"], ["id"]
    )
    op.alter_column("admin_notifications", "request_id", existing_type=sa.Uuid(), nullable=False)
    op.create_index(
        "uq_admin_notification_recipient_request", "admin_notifications", ["recipient_id", "request_id"], unique=True
    )
    for name in ("metadata", "student_id", "entity_id", "entity_type", "message", "title", "event_type"):
        op.drop_column("admin_notifications", name)
