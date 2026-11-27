"""Add a Free/Paid access flag to books.

A chapter (or study material) is free only when its book is free too, so books that already exist
are marked Free: every chapter that was free before stays free and nothing is locked by this upgrade.
Admins can switch a book to Paid. Books created from now on default to Paid (the model default).
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e49a1c7d2f60"
down_revision: Union[str, Sequence[str], None] = "b5c8e2f41a7d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "books",
        # Existing rows get TRUE (see above); the server default is dropped right after.
        sa.Column("is_free", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.alter_column("books", "is_free", existing_type=sa.Boolean(), server_default=None)


def downgrade() -> None:
    op.drop_column("books", "is_free")
