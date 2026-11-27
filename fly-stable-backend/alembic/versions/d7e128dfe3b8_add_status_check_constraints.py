"""add status check constraints

Revision ID: d7e128dfe3b8
Revises: 0f717e5d52e4
Create Date: 2026-10-26 20:08:30.338470

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'd7e128dfe3b8'
down_revision: Union[str, Sequence[str], None] = '0f717e5d52e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Allowed values for each status-like column, matching what the API writes.
CHECKS = {
    ("users", "status"): ("active", "inactive", "suspended"),
    ("orders", "status"): ("pending", "confirmed", "processing", "completed", "cancelled", "failed"),
    ("payments", "status"): ("pending", "paid", "failed"),
    ("entitlements", "status"): ("active", "suspended", "revoked", "expired"),
    ("exam_attempts", "status"): ("in_progress", "completed"),
    ("rental_orders", "status"): ("pending", "approved", "rejected", "shipped", "returned", "cancelled"),
    ("rental_products", "status"): ("active", "inactive"),
    ("mentors", "status"): ("active", "inactive"),
    ("news", "status"): ("draft", "published", "archived"),
    ("mentorship_bookings", "booking_status"): ("pending", "confirmed", "completed", "cancelled"),
    ("mentorship_bookings", "payment_status"): ("pending", "paid", "failed", "refunded"),
    ("questions", "difficulty"): ("easy", "medium", "hard"),
}


def _name(table: str, column: str) -> str:
    return f"ck_{table}_{column}"


def upgrade() -> None:
    """Upgrade schema.

    NOT VALID: new and updated rows are checked immediately, while existing rows are
    left alone so the migration cannot fail on legacy data. After cleaning any old
    values, run ALTER TABLE <table> VALIDATE CONSTRAINT <name> to cover them too.
    """
    for (table, column), values in CHECKS.items():
        allowed = ", ".join(f"'{value}'" for value in values)
        op.execute(
            f"ALTER TABLE {table} ADD CONSTRAINT {_name(table, column)} "
            f"CHECK ({column} IN ({allowed})) NOT VALID"
        )


def downgrade() -> None:
    """Downgrade schema."""
    for table, column in CHECKS:
        op.drop_constraint(_name(table, column), table, type_="check")
