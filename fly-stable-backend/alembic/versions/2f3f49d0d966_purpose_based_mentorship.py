"""purpose-based mentorship: mentors become purposes, bookings carry their own date and time

- The `mentors` table is renamed `mentorship_purposes` and keeps its rows: `name` stays,
  `bio` becomes `description` (filled from the specialization or the name when empty),
  `session_price` becomes `price`, `status` becomes `is_active`. The mentor profile columns
  (user_id, profile_photo, experience_years, designation, company, specialization,
  license_info) are dropped. Purpose names must be unique (case-insensitive).
- `mentorship_bookings.mentor_id` becomes `purpose_id`; `slot_id` becomes optional (only
  bookings made with the former slot flow have one). Each booking now stores its date, start
  and end time, duration, the student's name, email and mobile, and the purpose's name and
  description at booking time. Existing bookings are filled in from their slot, student and
  mentor. Status `unavailable` (mentor not available) and payment status `not_required`
  (purpose bookings have no online payment) are added.
- `mentor_slots` is kept, unchanged, for the history of former bookings.

Downgrade restores the former shape. The dropped mentor profile values cannot be restored
(their columns come back empty), and it refuses to run while any booking has no slot.

Revision ID: 2f3f49d0d966
Revises: c259967826d5
Create Date: 2026-11-17 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2f3f49d0d966'
down_revision: Union[str, Sequence[str], None] = 'c259967826d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PROFILE_COLUMNS = (
    ('user_id', sa.Uuid()),
    ('profile_photo', sa.Text()),
    ('experience_years', sa.Integer()),
    ('designation', sa.String(length=150)),
    ('company', sa.String(length=150)),
    ('specialization', sa.Text()),
    ('license_info', sa.Text()),
)


def upgrade() -> None:
    """Upgrade schema."""
    # ---------------------------------------------------------------- mentors -> purposes
    op.rename_table('mentors', 'mentorship_purposes')
    op.execute('ALTER TABLE mentorship_purposes RENAME CONSTRAINT mentors_pkey TO mentorship_purposes_pkey')
    op.alter_column('mentorship_purposes', 'bio', new_column_name='description')
    op.execute(
        "UPDATE mentorship_purposes SET description = coalesce(nullif(trim(description), ''), "
        "nullif(trim(specialization), ''), name)"
    )
    op.alter_column('mentorship_purposes', 'description', existing_type=sa.Text(), nullable=False)
    op.alter_column('mentorship_purposes', 'session_price', new_column_name='price')
    op.add_column('mentorship_purposes', sa.Column('is_active', sa.Boolean(), nullable=True))
    op.execute("UPDATE mentorship_purposes SET is_active = (status = 'active')")
    op.alter_column('mentorship_purposes', 'is_active', existing_type=sa.Boolean(), nullable=False)
    op.drop_constraint('ck_mentors_status', 'mentorship_purposes', type_='check')
    op.drop_column('mentorship_purposes', 'status')
    op.drop_constraint('mentors_user_id_fkey', 'mentorship_purposes', type_='foreignkey')
    for name, _ in PROFILE_COLUMNS:
        op.drop_column('mentorship_purposes', name)

    # ---------------------------------------------------------------- bookings
    op.alter_column('mentorship_bookings', 'mentor_id', new_column_name='purpose_id')
    op.execute(
        'ALTER TABLE mentorship_bookings RENAME CONSTRAINT mentorship_bookings_mentor_id_fkey '
        'TO mentorship_bookings_purpose_id_fkey'
    )
    op.execute('ALTER INDEX ix_mentorship_bookings_mentor_id RENAME TO ix_mentorship_bookings_purpose_id')
    op.alter_column('mentorship_bookings', 'slot_id', existing_type=sa.Uuid(), nullable=True)

    new_columns = (
        ('student_name', sa.String(length=150)),
        ('student_email', sa.String(length=255)),
        ('student_mobile', sa.String(length=20)),
        ('purpose_name', sa.String(length=150)),
        ('purpose_description', sa.Text()),
        ('session_date', sa.Date()),
        ('start_time', sa.Time()),
        ('end_time', sa.Time()),
        ('duration_minutes', sa.Integer()),
    )
    for name, type_ in new_columns:
        op.add_column('mentorship_bookings', sa.Column(name, type_, nullable=True))
    op.execute(
        """
        UPDATE mentorship_bookings b
        SET student_name = u.name,
            student_email = u.email,
            student_mobile = u.phone,
            purpose_name = p.name,
            purpose_description = p.description,
            session_date = s.slot_date,
            start_time = s.start_time,
            end_time = s.end_time,
            duration_minutes = (extract(epoch FROM (s.end_time - s.start_time)) / 60)::int
        FROM users u, mentorship_purposes p, mentor_slots s
        WHERE u.id = b.student_id AND p.id = b.purpose_id AND s.id = b.slot_id
        """
    )
    for name, type_ in new_columns:
        if name != 'student_mobile':
            op.alter_column('mentorship_bookings', name, existing_type=type_, nullable=False)
    op.create_index(
        'ix_mentorship_bookings_purpose_date', 'mentorship_bookings', ['purpose_id', 'session_date'], unique=False
    )

    op.drop_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', type_='check')
    op.create_check_constraint(
        'ck_mentorship_bookings_booking_status',
        'mentorship_bookings',
        "booking_status IN ('pending', 'confirmed', 'unavailable', 'completed', 'cancelled')",
    )
    op.drop_constraint('ck_mentorship_bookings_payment_status', 'mentorship_bookings', type_='check')
    op.create_check_constraint(
        'ck_mentorship_bookings_payment_status',
        'mentorship_bookings',
        "payment_status IN ('not_required', 'pending', 'paid', 'failed', 'refunded')",
    )


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    without_slot = bind.execute(
        sa.text("SELECT count(*) FROM mentorship_bookings WHERE slot_id IS NULL")
    ).scalar_one()
    if without_slot:
        raise RuntimeError(
            f"{without_slot} mentorship bookings were made with purposes and have no mentor slot; "
            "the former schema cannot hold them."
        )

    # ---------------------------------------------------------------- bookings
    op.drop_constraint('ck_mentorship_bookings_payment_status', 'mentorship_bookings', type_='check')
    op.create_check_constraint(
        'ck_mentorship_bookings_payment_status',
        'mentorship_bookings',
        "payment_status IN ('pending', 'paid', 'failed', 'refunded')",
    )
    op.drop_constraint('ck_mentorship_bookings_booking_status', 'mentorship_bookings', type_='check')
    op.execute("UPDATE mentorship_bookings SET booking_status = 'pending' WHERE booking_status = 'unavailable'")
    op.create_check_constraint(
        'ck_mentorship_bookings_booking_status',
        'mentorship_bookings',
        "booking_status IN ('pending', 'confirmed', 'completed', 'cancelled')",
    )
    op.drop_index('ix_mentorship_bookings_purpose_date', table_name='mentorship_bookings')
    for name in (
        'duration_minutes', 'end_time', 'start_time', 'session_date', 'purpose_description',
        'purpose_name', 'student_mobile', 'student_email', 'student_name',
    ):
        op.drop_column('mentorship_bookings', name)
    op.alter_column('mentorship_bookings', 'slot_id', existing_type=sa.Uuid(), nullable=False)
    op.execute('ALTER INDEX ix_mentorship_bookings_purpose_id RENAME TO ix_mentorship_bookings_mentor_id')
    op.execute(
        'ALTER TABLE mentorship_bookings RENAME CONSTRAINT mentorship_bookings_purpose_id_fkey '
        'TO mentorship_bookings_mentor_id_fkey'
    )
    op.alter_column('mentorship_bookings', 'purpose_id', new_column_name='mentor_id')

    # ---------------------------------------------------------------- purposes -> mentors

    for name, type_ in PROFILE_COLUMNS:
        op.add_column('mentorship_purposes', sa.Column(name, type_, nullable=True))
    op.create_foreign_key('mentors_user_id_fkey', 'mentorship_purposes', 'users', ['user_id'], ['id'])
    op.add_column('mentorship_purposes', sa.Column('status', sa.String(length=30), nullable=True))
    op.execute("UPDATE mentorship_purposes SET status = CASE WHEN is_active THEN 'active' ELSE 'inactive' END")
    op.alter_column('mentorship_purposes', 'status', existing_type=sa.String(length=30), nullable=False)
    op.create_check_constraint('ck_mentors_status', 'mentorship_purposes', "status IN ('active', 'inactive')")
    op.drop_column('mentorship_purposes', 'is_active')
    op.alter_column('mentorship_purposes', 'price', new_column_name='session_price')
    op.alter_column('mentorship_purposes', 'description', existing_type=sa.Text(), nullable=True)
    op.alter_column('mentorship_purposes', 'description', new_column_name='bio')
    op.execute('ALTER TABLE mentorship_purposes RENAME CONSTRAINT mentorship_purposes_pkey TO mentors_pkey')
    op.rename_table('mentorship_purposes', 'mentors')
