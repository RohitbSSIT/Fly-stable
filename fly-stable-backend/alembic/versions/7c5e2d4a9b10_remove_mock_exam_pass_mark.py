"""remove mock exam pass mark

Subject-wise mock exams no longer have a pass mark or a pass/fail result; the score (correct
answers out of all questions) stays. Drops mock_exam_configurations.passing_percentage and
mock_exam_attempts.passing_percentage / is_passed. The hand-built exams (mock_exams,
exam_attempts) keep their own pass mark columns.

Revision ID: 7c5e2d4a9b10
Revises: 0194c9592861
Create Date: 2026-11-05 07:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c5e2d4a9b10'
down_revision: Union[str, Sequence[str], None] = '0194c9592861'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint('ck_mock_exam_configurations_passing', 'mock_exam_configurations', type_='check')
    op.drop_column('mock_exam_configurations', 'passing_percentage')
    op.drop_column('mock_exam_attempts', 'is_passed')
    op.drop_column('mock_exam_attempts', 'passing_percentage')


def downgrade() -> None:
    """Downgrade schema. The pass mark comes back as 70% and past results without a verdict."""
    op.add_column(
        'mock_exam_attempts',
        sa.Column('passing_percentage', sa.Numeric(precision=5, scale=2), nullable=False, server_default='70.00'),
    )
    op.add_column('mock_exam_attempts', sa.Column('is_passed', sa.Boolean(), nullable=True))
    op.add_column(
        'mock_exam_configurations',
        sa.Column('passing_percentage', sa.Numeric(precision=5, scale=2), nullable=False, server_default='70.00'),
    )
    op.create_check_constraint(
        'ck_mock_exam_configurations_passing', 'mock_exam_configurations', 'passing_percentage BETWEEN 0 AND 100'
    )
    op.alter_column('mock_exam_attempts', 'passing_percentage', server_default=None)
    op.alter_column('mock_exam_configurations', 'passing_percentage', server_default=None)
