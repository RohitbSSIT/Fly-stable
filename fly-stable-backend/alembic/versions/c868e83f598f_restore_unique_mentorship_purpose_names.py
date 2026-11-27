"""restore the unique (case-insensitive) mentorship purpose name index

The model declares uq_mentorship_purposes_name, but it was removed from 2f3f49d0d966 after that
revision had been shared, so databases built from it lack it (and `alembic check` fails). Without
the index, two admins saving the same purpose name at the same time both succeed.

Stops with the duplicate names if any exist, so an admin can rename them first.

Revision ID: c868e83f598f
Revises: 1fe6e1d8f123
Create Date: 2026-11-18 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c868e83f598f'
down_revision: Union[str, Sequence[str], None] = '1fe6e1d8f123'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    duplicates = op.get_bind().execute(
        sa.text("SELECT lower(name) FROM mentorship_purposes GROUP BY lower(name) HAVING count(*) > 1")
    ).scalars().all()
    if duplicates:
        raise RuntimeError(
            "Mentorship purpose names must be unique; rename these in the admin first: " + ", ".join(duplicates)
        )
    op.create_index('uq_mentorship_purposes_name', 'mentorship_purposes', [sa.text('lower(name)')], unique=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_mentorship_purposes_name', table_name='mentorship_purposes')
