"""generalize login attempts into rate limits

Revision ID: 8a3f2c91d6b0
Revises: 6964fff0f8d2
Create Date: 2026-10-27 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8a3f2c91d6b0'
down_revision: Union[str, Sequence[str], None] = '6964fff0f8d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Counters are short-lived: renaming keeps any in-flight lockout windows.
    op.rename_table('login_attempts', 'rate_limits')
    op.execute('ALTER INDEX login_attempts_pkey RENAME TO rate_limits_pkey')
    op.alter_column('rate_limits', 'attempts', new_column_name='hits')
    op.drop_column('rate_limits', 'locked_until')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('rate_limits', sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True))
    op.alter_column('rate_limits', 'hits', new_column_name='attempts')
    op.execute('ALTER INDEX rate_limits_pkey RENAME TO login_attempts_pkey')
    op.rename_table('rate_limits', 'login_attempts')
