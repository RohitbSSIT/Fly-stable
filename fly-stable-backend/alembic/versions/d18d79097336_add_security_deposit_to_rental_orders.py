"""add security deposit to rental orders

Revision ID: d18d79097336
Revises: 3d453b67ef1b
Create Date: 2026-10-21 11:41:01.226607

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "d18d79097336"
down_revision: Union[str, Sequence[str], None] = "3d453b67ef1b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "rental_orders",
        sa.Column(
            "security_deposit",
            sa.Numeric(10, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
    )


def downgrade() -> None:
    op.drop_column("rental_orders", "security_deposit")
