"""separate MCQ Practice and Mock Exam question sets

Adds questions.section ('practice' or 'mock_exam'). Each section lists, draws, edits and deletes
only its own questions.

Existing rows are classified without copying or deleting anything: a question with a module
becomes a practice question (MCQ Practice lists a module's questions); a question without a
module can only have come from the Mock Exam admin and becomes a mock exam question. Mock exam
banks therefore start with only those; admins add Mock Exam questions from the Mock Exams tab.

A check keeps every practice question attached to a module.

Revision ID: c259967826d5
Revises: 7ab84267084b
Create Date: 2026-11-12 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c259967826d5'
down_revision: Union[str, Sequence[str], None] = '7ab84267084b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('questions', sa.Column('section', sa.String(length=20), nullable=True))
    op.execute(
        "UPDATE questions SET section = CASE WHEN module_id IS NULL THEN 'mock_exam' ELSE 'practice' END"
    )
    op.alter_column('questions', 'section', existing_type=sa.String(length=20), nullable=False)
    op.create_index(op.f('ix_questions_section'), 'questions', ['section'], unique=False)
    op.create_check_constraint('ck_questions_section', 'questions', "section IN ('practice', 'mock_exam')")
    op.create_check_constraint(
        'ck_questions_practice_needs_module', 'questions', "section <> 'practice' OR module_id IS NOT NULL"
    )


def downgrade() -> None:
    """Downgrade schema. Both sets share one bank again; no question is removed."""
    op.drop_constraint('ck_questions_practice_needs_module', 'questions', type_='check')
    op.drop_constraint('ck_questions_section', 'questions', type_='check')
    op.drop_index(op.f('ix_questions_section'), table_name='questions')
    op.drop_column('questions', 'section')
