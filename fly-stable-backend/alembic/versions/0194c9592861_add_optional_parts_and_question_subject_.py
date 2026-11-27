"""add optional parts and question subject scope

- parts: an optional grouping of a book's modules (Book -> Part -> Modules). modules.part_id is
  nullable; a composite foreign key makes sure a module's part belongs to the module's own book.
- questions get their own subject_id (required, backfilled from the module's book) and book_id
  (optional, backfilled), and module_id becomes optional. Composite foreign keys keep a question's
  book inside its subject and its module inside its book.
- Module access now follows each module's own Free/Paid flag. Modules of subjects that are marked
  free were open to everyone through the subject; they are marked free here so no student loses
  access. (Not reverted on downgrade: the flag cannot tell which modules were free before.)

Revision ID: 0194c9592861
Revises: b1e897391d35
Create Date: 2026-11-05 06:56:47.277728

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0194c9592861'
down_revision: Union[str, Sequence[str], None] = 'b1e897391d35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Parts
    op.create_table('parts',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('book_id', sa.Uuid(), nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('display_order', sa.Integer(), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['book_id'], ['books.id'], ),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('id', 'book_id', name='uq_parts_id_book')
    )
    op.create_index(op.f('ix_parts_book_id'), 'parts', ['book_id'], unique=False)

    op.add_column('modules', sa.Column('part_id', sa.Uuid(), nullable=True))
    op.create_index(op.f('ix_modules_part_id'), 'modules', ['part_id'], unique=False)
    op.create_unique_constraint('uq_modules_id_book', 'modules', ['id', 'book_id'])
    op.create_foreign_key('fk_modules_part_same_book', 'modules', 'parts', ['part_id', 'book_id'], ['id', 'book_id'])

    # Question scope: add, backfill from the module's book, then require the subject.
    op.create_unique_constraint('uq_books_id_subject', 'books', ['id', 'subject_id'])
    op.add_column('questions', sa.Column('subject_id', sa.Uuid(), nullable=True))
    op.add_column('questions', sa.Column('book_id', sa.Uuid(), nullable=True))
    op.execute(
        """
        UPDATE questions q
        SET book_id = m.book_id, subject_id = b.subject_id
        FROM modules m JOIN books b ON b.id = m.book_id
        WHERE m.id = q.module_id
        """
    )
    op.alter_column('questions', 'subject_id', existing_type=sa.Uuid(), nullable=False)
    op.alter_column('questions', 'module_id', existing_type=sa.UUID(), nullable=True)
    op.create_index(op.f('ix_questions_book_id'), 'questions', ['book_id'], unique=False)
    op.create_index(op.f('ix_questions_subject_id'), 'questions', ['subject_id'], unique=False)
    op.create_foreign_key(None, 'questions', 'subjects', ['subject_id'], ['id'])
    op.create_foreign_key('fk_questions_book_in_subject', 'questions', 'books', ['book_id', 'subject_id'], ['id', 'subject_id'])
    op.create_foreign_key('fk_questions_module_in_book', 'questions', 'modules', ['module_id', 'book_id'], ['id', 'book_id'])
    op.create_check_constraint('ck_questions_module_needs_book', 'questions', 'module_id IS NULL OR book_id IS NOT NULL')

    # Keep today's access: modules of free subjects become free modules.
    op.execute(
        """
        UPDATE modules m SET is_free = true
        FROM books b JOIN subjects s ON s.id = b.subject_id
        WHERE b.id = m.book_id AND s.is_free AND NOT m.is_free
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    missing = op.get_bind().execute(sa.text("SELECT count(*) FROM questions WHERE module_id IS NULL")).scalar_one()
    if missing:
        raise RuntimeError(
            f"{missing} questions have no module; assign them to a module (or delete them) before downgrading."
        )
    op.drop_constraint('ck_questions_module_needs_book', 'questions', type_='check')
    op.drop_constraint('fk_questions_module_in_book', 'questions', type_='foreignkey')
    op.drop_constraint('fk_questions_book_in_subject', 'questions', type_='foreignkey')
    op.drop_constraint('questions_subject_id_fkey', 'questions', type_='foreignkey')
    op.drop_index(op.f('ix_questions_subject_id'), table_name='questions')
    op.drop_index(op.f('ix_questions_book_id'), table_name='questions')
    op.alter_column('questions', 'module_id', existing_type=sa.UUID(), nullable=False)
    op.drop_column('questions', 'book_id')
    op.drop_column('questions', 'subject_id')
    op.drop_constraint('uq_books_id_subject', 'books', type_='unique')

    op.drop_constraint('fk_modules_part_same_book', 'modules', type_='foreignkey')
    op.drop_constraint('uq_modules_id_book', 'modules', type_='unique')
    op.drop_index(op.f('ix_modules_part_id'), table_name='modules')
    op.drop_column('modules', 'part_id')
    op.drop_index(op.f('ix_parts_book_id'), table_name='parts')
    op.drop_table('parts')
