"""add exam attempt deadline and single in-progress attempt

Revision ID: fce7209b0481
Revises: b3a065617ee4
Create Date: 2026-10-26 19:55:01.958978

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'fce7209b0481'
down_revision: Union[str, Sequence[str], None] = 'b3a065617ee4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('exam_attempts', sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True))
    # Existing attempts get the deadline their exam's duration implies.
    op.execute(
        "UPDATE exam_attempts AS a SET expires_at = a.started_at + make_interval(mins => e.duration_minutes) "
        "FROM mock_exams AS e WHERE e.id = a.exam_id"
    )
    op.alter_column('exam_attempts', 'expires_at', nullable=False)

    duplicates = op.get_bind().execute(sa.text(
        "SELECT count(*) FROM (SELECT 1 FROM exam_attempts WHERE status = 'in_progress' "
        "GROUP BY exam_id, student_id HAVING count(*) > 1) AS d"
    )).scalar_one()
    if duplicates:
        raise RuntimeError(
            f"{duplicates} student/exam pairs have more than one in-progress attempt; "
            "resolve them before running this migration."
        )
    op.create_index('uq_exam_attempts_one_in_progress', 'exam_attempts', ['exam_id', 'student_id'], unique=True, postgresql_where=sa.text("status = 'in_progress'"))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_exam_attempts_one_in_progress', table_name='exam_attempts', postgresql_where=sa.text("status = 'in_progress'"))
    op.drop_column('exam_attempts', 'expires_at')
