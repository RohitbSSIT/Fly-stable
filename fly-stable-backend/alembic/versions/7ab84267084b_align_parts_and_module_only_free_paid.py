"""align parts and module-only Free/Paid with the current models

Brings a database migrated through 0194c9592861 -> 7c5e2d4a9b10 to the schema the current
models use:

- renames the module -> part composite foreign key from fk_modules_part_same_book to
  fk_modules_part_in_book (same columns and rule; no data changes);
- drops parts.created_by (the Part model does not record who created a part);
- drops subjects.is_free: Free/Paid is set per module only. 0194c9592861 already marked every
  module of a free subject as free, so no student loses access. The column is NOT NULL without a
  default, so it must go before the current code can create subjects.

Downgrade restores both columns empty-handed: subjects come back as paid (is_free = false) and
parts.created_by comes back NULL.

Revision ID: 7ab84267084b
Revises: 7c5e2d4a9b10
Create Date: 2026-11-05 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7ab84267084b'
down_revision: Union[str, Sequence[str], None] = '7c5e2d4a9b10'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute('ALTER TABLE modules RENAME CONSTRAINT fk_modules_part_same_book TO fk_modules_part_in_book')
    op.drop_column('parts', 'created_by')
    op.drop_column('subjects', 'is_free')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('subjects', sa.Column('is_free', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.alter_column('subjects', 'is_free', server_default=None)
    op.add_column('parts', sa.Column('created_by', sa.Uuid(), nullable=True))
    op.create_foreign_key('parts_created_by_fkey', 'parts', 'users', ['created_by'], ['id'])
    op.execute('ALTER TABLE modules RENAME CONSTRAINT fk_modules_part_in_book TO fk_modules_part_same_book')
