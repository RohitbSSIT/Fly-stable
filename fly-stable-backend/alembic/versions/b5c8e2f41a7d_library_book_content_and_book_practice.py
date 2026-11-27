"""Library: direct book content and book-level MCQ Practice questions

- module_content_blocks: content can sit directly in a book. Adds a nullable book_id (FK books),
  makes module_id nullable, and a check keeps exactly one parent (chapter or book). Existing rows
  keep their module and stay valid.
- questions: a practice question needs a book instead of a chapter (the chapter is optional).
  Every existing practice question has a chapter, hence a book (ck_questions_module_needs_book),
  so the new check holds for all existing rows. Mock exam questions are not affected.

No rows are changed. The downgrade refuses to run while book-level content or book-level practice
questions exist, rather than deleting them.

Revision ID: b5c8e2f41a7d
Revises: d37cbca84f22
Create Date: 2026-11-23 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b5c8e2f41a7d'
down_revision: Union[str, Sequence[str], None] = 'd37cbca84f22'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('module_content_blocks', sa.Column('book_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(
        'module_content_blocks_book_id_fkey', 'module_content_blocks', 'books', ['book_id'], ['id']
    )
    op.create_index(op.f('ix_module_content_blocks_book_id'), 'module_content_blocks', ['book_id'], unique=False)
    op.alter_column('module_content_blocks', 'module_id', existing_type=sa.Uuid(), nullable=True)
    op.create_check_constraint(
        'ck_content_blocks_one_parent', 'module_content_blocks', '(module_id IS NULL) <> (book_id IS NULL)'
    )

    op.drop_constraint('ck_questions_practice_needs_module', 'questions', type_='check')
    op.create_check_constraint(
        'ck_questions_practice_needs_book', 'questions', "section <> 'practice' OR book_id IS NOT NULL"
    )


def downgrade() -> None:
    """Downgrade schema (only while nothing depends on the new structure)."""
    connection = op.get_bind()
    book_blocks = connection.execute(sa.text('SELECT count(*) FROM module_content_blocks WHERE module_id IS NULL')).scalar()
    book_questions = connection.execute(
        sa.text("SELECT count(*) FROM questions WHERE section = 'practice' AND module_id IS NULL")
    ).scalar()
    if book_blocks or book_questions:
        raise RuntimeError(
            f"Cannot downgrade: {book_blocks} book-level content block(s) and {book_questions} book-level practice "
            "question(s) exist. Move them into a chapter or remove them first."
        )
    op.drop_constraint('ck_questions_practice_needs_book', 'questions', type_='check')
    op.create_check_constraint(
        'ck_questions_practice_needs_module', 'questions', "section <> 'practice' OR module_id IS NOT NULL"
    )

    op.drop_constraint('ck_content_blocks_one_parent', 'module_content_blocks', type_='check')
    op.alter_column('module_content_blocks', 'module_id', existing_type=sa.Uuid(), nullable=False)
    op.drop_index(op.f('ix_module_content_blocks_book_id'), table_name='module_content_blocks')
    op.drop_constraint('module_content_blocks_book_id_fkey', 'module_content_blocks', type_='foreignkey')
    op.drop_column('module_content_blocks', 'book_id')
