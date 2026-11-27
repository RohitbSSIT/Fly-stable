"""add payment refunds

Revision ID: f0caafbf7e2c
Revises: c68597bc2917
Create Date: 2026-10-27 21:06:51.027620

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f0caafbf7e2c'
down_revision: Union[str, Sequence[str], None] = 'c68597bc2917'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


STATUSES = "'pending', 'paid', 'failed'"


def _status_check(statuses: str) -> None:
    # NOT VALID like the original constraint (d7e128dfe3b8): existing rows are not re-scanned.
    op.drop_constraint('ck_payments_status', 'payments', type_='check')
    op.execute(f"ALTER TABLE payments ADD CONSTRAINT ck_payments_status CHECK (status IN ({statuses})) NOT VALID")


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('payments', sa.Column('refund_id', sa.String(length=150), nullable=True))
    op.add_column('payments', sa.Column('refund_reason', sa.String(length=500), nullable=True))
    op.add_column('payments', sa.Column('refunded_at', sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint('payments_refund_id_key', 'payments', ['refund_id'])
    _status_check(STATUSES + ", 'refunded'")


def downgrade() -> None:
    """Downgrade schema."""
    _status_check(STATUSES)
    op.drop_constraint('payments_refund_id_key', 'payments', type_='unique')
    op.drop_column('payments', 'refunded_at')
    op.drop_column('payments', 'refund_reason')
    op.drop_column('payments', 'refund_id')
