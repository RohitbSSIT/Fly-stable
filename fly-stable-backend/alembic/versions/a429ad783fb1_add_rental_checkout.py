"""Add rental price snapshots and Razorpay checkout.

Revision ID: a429ad783fb1
Revises: d37cbca84f22
"""

import sqlalchemy as sa
from alembic import op

revision = "a429ad783fb1"
down_revision = "d37cbca84f22"
branch_labels = None
depends_on = None

LEGACY_STATUSES = "'pending', 'approved', 'rejected', 'shipped', 'returned', 'cancelled'"


def upgrade() -> None:
    op.add_column("rental_products", sa.Column(
        "deposit_required", sa.Boolean(), nullable=False, server_default=sa.false(),
    ))
    op.execute("UPDATE rental_products SET deposit_required = true WHERE security_deposit > 0")
    op.create_check_constraint(
        "ck_rental_products_deposit", "rental_products",
        "(deposit_required AND security_deposit > 0) OR (NOT deposit_required AND security_deposit = 0)",
    )

    op.add_column("rental_orders", sa.Column("rental_amount", sa.Numeric(10, 2)))
    op.alter_column("rental_orders", "total_amount", type_=sa.Numeric(11, 2))
    op.drop_constraint("ck_rental_orders_status", "rental_orders", type_="check")
    op.execute("UPDATE rental_orders SET rental_amount = total_amount, total_amount = total_amount + security_deposit")
    op.alter_column("rental_orders", "rental_amount", nullable=False)
    op.create_check_constraint(
        "ck_rental_orders_total", "rental_orders", "total_amount = rental_amount + security_deposit",
    )
    op.execute(
        "ALTER TABLE rental_orders ADD CONSTRAINT ck_rental_orders_status "
        f"CHECK (status IN ({LEGACY_STATUSES}, 'confirmed')) NOT VALID"
    )

    op.add_column("payments", sa.Column("rental_order_id", sa.Uuid()))
    op.create_foreign_key("fk_payments_rental_order_id", "payments", "rental_orders", ["rental_order_id"], ["id"])
    op.create_unique_constraint("uq_payments_rental_order_id", "payments", ["rental_order_id"])
    op.alter_column("payments", "order_id", nullable=True)
    op.create_check_constraint(
        "ck_payments_one_order", "payments", "(order_id IS NULL) <> (rental_order_id IS NULL)",
    )


def downgrade() -> None:
    # A rollback cannot represent checkout records in the previous payment schema.
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM payments WHERE rental_order_id IS NOT NULL)
                OR EXISTS (SELECT 1 FROM rental_orders WHERE status = 'confirmed') THEN
                RAISE EXCEPTION 'Rental checkout records require this migration';
            END IF;
        END $$
    """)
    op.drop_constraint("ck_payments_one_order", "payments", type_="check")
    op.alter_column("payments", "order_id", nullable=False)
    op.drop_constraint("uq_payments_rental_order_id", "payments", type_="unique")
    op.drop_constraint("fk_payments_rental_order_id", "payments", type_="foreignkey")
    op.drop_column("payments", "rental_order_id")
    op.drop_constraint("ck_rental_orders_status", "rental_orders", type_="check")
    op.drop_constraint("ck_rental_orders_total", "rental_orders", type_="check")
    op.execute("UPDATE rental_orders SET total_amount = rental_amount")
    op.execute(
        "ALTER TABLE rental_orders ADD CONSTRAINT ck_rental_orders_status "
        f"CHECK (status IN ({LEGACY_STATUSES})) NOT VALID"
    )
    op.alter_column("rental_orders", "total_amount", type_=sa.Numeric(10, 2))
    op.drop_column("rental_orders", "rental_amount")
    op.drop_constraint("ck_rental_products_deposit", "rental_products", type_="check")
    op.drop_column("rental_products", "deposit_required")
