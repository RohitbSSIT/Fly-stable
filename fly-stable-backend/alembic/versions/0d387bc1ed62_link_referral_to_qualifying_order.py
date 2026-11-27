"""Link a referral to the order that made it eligible."""

import sqlalchemy as sa
from alembic import op

from app.core.config import settings


revision = "0d387bc1ed62"
down_revision = "8f4e2c1a7b39"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("student_referrals", sa.Column("qualifying_order_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_student_referrals_qualifying_order", "student_referrals", "orders",
        ["qualifying_order_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_student_referrals_qualifying_order_id", "student_referrals", ["qualifying_order_id"])

    # Older captures bypassed referral processing. For already-approved or eligible
    # referrals, only recover an order link when the historical match is unambiguous.
    op.execute(sa.text("""
        WITH candidates AS (
            SELECT r.id AS referral_id, p.order_id, min(p.paid_at) AS paid_at
            FROM student_referrals r
            JOIN payments p ON p.user_id = r.referred_user_id
            JOIN orders o ON o.id = p.order_id AND o.user_id = r.referred_user_id
            WHERE p.provider_payment_id IS NOT NULL
              AND p.paid_at >= r.registered_at
              AND (
                  (r.referral_status IN ('registered', 'verified') AND p.status = 'paid')
                  OR (r.referral_status IN ('eligible', 'approved')
                      AND p.status IN ('paid', 'refunded') AND p.paid_at <= r.eligible_at)
              )
              AND EXISTS (
                  SELECT 1 FROM order_items i
                  JOIN subscription_plans s ON s.id = i.item_id
                  WHERE i.order_id = o.id AND i.item_type = 'subscription_plan'
                    AND upper(s.code) NOT LIKE 'TRIAL%' AND i.total_amount >= :minimum_value
              )
            GROUP BY r.id, p.order_id
        ), first_orders AS (
            SELECT DISTINCT ON (referral_id) referral_id, order_id, paid_at,
                count(*) OVER (PARTITION BY referral_id) AS matching_orders
            FROM candidates
            ORDER BY referral_id, paid_at, order_id
        )
        UPDATE student_referrals r
        SET qualifying_order_id = f.order_id,
            referral_status = CASE WHEN r.referral_status IN ('registered', 'verified')
                THEN 'eligible' ELSE r.referral_status END,
            eligible_at = COALESCE(r.eligible_at, f.paid_at)
        FROM first_orders f
        WHERE r.id = f.referral_id
          AND (r.referral_status IN ('registered', 'verified') OR f.matching_orders = 1)
    """).bindparams(sa.bindparam("minimum_value", settings.REFERRAL_MIN_SUBSCRIPTION_VALUE, type_=sa.Numeric())))


def downgrade() -> None:
    op.drop_index("ix_student_referrals_qualifying_order_id", table_name="student_referrals")
    op.drop_constraint("fk_student_referrals_qualifying_order", "student_referrals", type_="foreignkey")
    op.drop_column("student_referrals", "qualifying_order_id")
