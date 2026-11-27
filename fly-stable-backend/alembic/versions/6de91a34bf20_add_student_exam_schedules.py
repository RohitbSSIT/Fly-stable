"""Add student exam schedules, mock exam totals and mentor assignments."""

import sqlalchemy as sa
from alembic import op


revision = "6de91a34bf20"
down_revision = "c48b69cd5dad"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "exam_schedules",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_id", sa.Uuid(), sa.ForeignKey("subjects.id"), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.CheckConstraint(
            "status IN ('scheduled', 'cancelled', 'completed')", name="ck_exam_schedules_status"
        ),
    )
    op.create_index("ix_exam_schedules_subject_id", "exam_schedules", ["subject_id"])
    op.create_index("ix_exam_schedules_scheduled_at", "exam_schedules", ["scheduled_at"])
    op.add_column("exam_attempts", sa.Column("total_marks", sa.Integer(), nullable=True))
    op.add_column("mentorship_bookings", sa.Column("mentor_name", sa.String(150), nullable=True))


def downgrade() -> None:
    op.drop_column("mentorship_bookings", "mentor_name")
    op.drop_column("exam_attempts", "total_marks")
    op.drop_table("exam_schedules")
