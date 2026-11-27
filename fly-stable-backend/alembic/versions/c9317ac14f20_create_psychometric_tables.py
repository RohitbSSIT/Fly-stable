"""create psychometric assessment tables

Revision ID: c9317ac14f20
Revises: c259967826d5
Create Date: 2026-11-17 12:15:00.000000

"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa


revision: str = "c9317ac14f20"
down_revision: Union[str, Sequence[str], None] = "c259967826d5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The original psychometric branch recorded the mentorship revision after this one.
    # Its databases can already have these tables when joining the two histories.
    if not context.is_offline_mode():
        tables = set(sa.inspect(op.get_bind()).get_table_names())
        if {
            "psychometric_assessments",
            "psychometric_questions",
            "psychometric_attempts",
            "psychometric_answers",
            "psychometric_results",
        }.issubset(tables):
            return

    op.create_table(
        "psychometric_assessments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("assessment_type", sa.String(length=30), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("provider_key", sa.String(length=100), nullable=True),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "assessment_type IN ('physics_math', 'personality')",
            name="ck_psychometric_assessments_type",
        ),
        sa.CheckConstraint(
            "duration_minutes BETWEEN 1 AND 600",
            name="ck_psychometric_assessments_duration",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "psychometric_questions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("assessment_id", sa.Uuid(), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("options", sa.JSON(), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("correct_option_key", sa.String(length=20), nullable=True),
        sa.Column("question_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["assessment_id"], ["psychometric_assessments.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "assessment_id", "question_order", name="uq_psychometric_questions_order"
        ),
    )
    op.create_index(
        op.f("ix_psychometric_questions_assessment_id"),
        "psychometric_questions",
        ["assessment_id"],
        unique=False,
    )
    op.create_table(
        "psychometric_attempts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("assessment_id", sa.Uuid(), nullable=False),
        sa.Column("student_id", sa.Uuid(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("question_ids", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('in_progress', 'submitted')",
            name="ck_psychometric_attempts_status",
        ),
        sa.CheckConstraint(
            "duration_minutes BETWEEN 1 AND 600",
            name="ck_psychometric_attempts_duration",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"], ["psychometric_assessments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_psychometric_attempts_assessment_id"),
        "psychometric_attempts",
        ["assessment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_psychometric_attempts_student_id"),
        "psychometric_attempts",
        ["student_id"],
        unique=False,
    )
    op.create_index(
        "ix_psychometric_attempts_student_created",
        "psychometric_attempts",
        ["student_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "psychometric_answers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=False),
        sa.Column("selected_option_key", sa.String(length=20), nullable=True),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["attempt_id"], ["psychometric_attempts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["question_id"], ["psychometric_questions.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "attempt_id",
            "question_id",
            name="uq_psychometric_answers_attempt_question",
        ),
    )
    op.create_index(
        op.f("ix_psychometric_answers_attempt_id"),
        "psychometric_answers",
        ["attempt_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_psychometric_answers_question_id"),
        "psychometric_answers",
        ["question_id"],
        unique=False,
    )
    op.create_table(
        "psychometric_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("score", sa.Numeric(precision=8, scale=2), nullable=True),
        sa.Column("max_score", sa.Numeric(precision=8, scale=2), nullable=True),
        sa.Column("report", sa.JSON(), nullable=True),
        sa.Column("provider_result_id", sa.String(length=200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["attempt_id"], ["psychometric_attempts.id"], ondelete="CASCADE"
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'completed')",
            name="ck_psychometric_results_status",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider_result_id"),
    )
    op.create_index(
        op.f("ix_psychometric_results_attempt_id"),
        "psychometric_results",
        ["attempt_id"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_psychometric_results_attempt_id"),
        table_name="psychometric_results",
    )
    op.drop_table("psychometric_results")
    op.drop_index(
        op.f("ix_psychometric_answers_question_id"),
        table_name="psychometric_answers",
    )
    op.drop_index(
        op.f("ix_psychometric_answers_attempt_id"),
        table_name="psychometric_answers",
    )
    op.drop_table("psychometric_answers")
    op.drop_index(
        "ix_psychometric_attempts_student_created",
        table_name="psychometric_attempts",
    )
    op.drop_index(
        op.f("ix_psychometric_attempts_student_id"),
        table_name="psychometric_attempts",
    )
    op.drop_index(
        op.f("ix_psychometric_attempts_assessment_id"),
        table_name="psychometric_attempts",
    )
    op.drop_table("psychometric_attempts")
    op.drop_index(
        op.f("ix_psychometric_questions_assessment_id"),
        table_name="psychometric_questions",
    )
    op.drop_table("psychometric_questions")
    op.drop_table("psychometric_assessments")
