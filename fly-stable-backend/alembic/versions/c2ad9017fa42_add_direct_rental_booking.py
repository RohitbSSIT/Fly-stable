"""Store unpaid rental bookings and index admin reporting.

Revision ID: c2ad9017fa42
Revises: b73e94ba2901
"""

import sqlalchemy as sa
from alembic import op

revision = "c2ad9017fa42"
down_revision = "b73e94ba2901"
branch_labels = None
depends_on = None

INDEXES = (
    ("ix_rental_orders_student_created", "rental_orders", ["student_id", "created_at", "id"]),
    ("ix_users_created_at", "users", ["created_at"]),
    ("ix_payments_status_paid_at", "payments", ["status", "paid_at"]),
    ("ix_payment_events_outcome_received_at", "payment_events", ["outcome", "received_at"]),
    ("ix_practice_answers_answered_at", "practice_answers", ["answered_at"]),
    ("ix_study_progress_started_at", "study_progress", ["started_at"]),
    ("ix_study_progress_completed_at", "study_progress", ["completed_at"]),
    ("ix_exam_attempts_started_at", "exam_attempts", ["started_at"]),
    ("ix_mock_exam_attempts_started_at", "mock_exam_attempts", ["started_at"]),
    ("ix_psychometric_attempts_started_at", "psychometric_attempts", ["started_at"]),
    ("ix_psychometric_attempts_submitted_at", "psychometric_attempts", ["submitted_at"]),
)


def upgrade() -> None:
    op.add_column("rental_products", sa.Column("max_duration_days", sa.Integer()))
    op.create_check_constraint("ck_rental_products_duration", "rental_products", "max_duration_days > 0")
    op.add_column("rental_orders", sa.Column("payment_due", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("rental_order_items", sa.Column("security_deposit", sa.Numeric(10, 2)))
    for name, table, columns in INDEXES:
        op.create_index(name, table, columns)


def downgrade() -> None:
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM rental_orders WHERE payment_due)
               OR EXISTS (SELECT 1 FROM rental_products WHERE max_duration_days IS NOT NULL) THEN
                RAISE EXCEPTION 'Direct rental booking data requires this migration';
            END IF;
        END $$
    """)
    for name, table, _ in reversed(INDEXES):
        op.drop_index(name, table_name=table)
    op.drop_column("rental_order_items", "security_deposit")
    op.drop_column("rental_orders", "payment_due")
    op.drop_constraint("ck_rental_products_duration", "rental_products", type_="check")
    op.drop_column("rental_products", "max_duration_days")
