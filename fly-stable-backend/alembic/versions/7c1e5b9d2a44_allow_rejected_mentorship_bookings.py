"""Allow the 'rejected' mentorship booking status

The API and admin workflow accept 'rejected' (pending/unavailable -> rejected), but the database
check still listed only pending, confirmed, unavailable, completed and cancelled, so rejecting a
booking failed with a database error. Only the check constraint changes; no rows are touched.

The downgrade refuses to run while rejected bookings exist, rather than changing them.

Revision ID: 7c1e5b9d2a44
Revises: 0d387bc1ed62
Create Date: 2026-11-26 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7c1e5b9d2a44'
down_revision: Union[str, Sequence[str], None] = '0d387bc1ed62'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_WITH_REJECTED = "booking_status IN ('pending', 'confirmed', 'rejected', 'unavailable', 'completed', 'cancelled')"
_WITHOUT_REJECTED = "booking_status IN ('pending', 'confirmed', 'unavailable', 'completed', 'cancelled')"


def upgrade() -> None:
    op.drop_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', type_='check')
    op.create_check_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', _WITH_REJECTED)


def downgrade() -> None:
    rejected = op.get_bind().execute(
        sa.text("SELECT count(*) FROM mentorship_bookings WHERE booking_status = 'rejected'")
    ).scalar()
    if rejected:
        raise RuntimeError(
            f"Cannot downgrade: {rejected} rejected mentorship booking(s) exist. Change their status first."
        )
    op.drop_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', type_='check')
    op.create_check_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', _WITHOUT_REJECTED)
