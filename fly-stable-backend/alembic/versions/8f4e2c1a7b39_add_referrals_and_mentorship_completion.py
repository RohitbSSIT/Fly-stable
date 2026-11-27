"""Add referral ledger tables and mentorship completion timestamp."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "8f4e2c1a7b39"
down_revision = "6de91a34bf20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "mentorship_bookings",
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "student_referral_codes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("referral_code", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("student_id", name="uq_student_referral_code_student"),
        sa.UniqueConstraint("referral_code", name="uq_student_referral_code"),
    )
    op.create_index("ix_student_referral_codes_student_id", "student_referral_codes", ["student_id"])
    op.create_index("ix_student_referral_codes_referral_code", "student_referral_codes", ["referral_code"])

    op.create_table(
        "student_referrals",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("referrer_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("referred_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("referral_status", sa.String(length=30), nullable=False, server_default="registered"),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("eligible_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("referrer_user_id", "referred_user_id", name="uq_student_referral_pair"),
        sa.UniqueConstraint("referred_user_id", name="uq_student_referral_referred"),
    )
    op.create_index("ix_student_referrals_referrer_user_id", "student_referrals", ["referrer_user_id"])
    op.create_index("ix_student_referrals_referred_user_id", "student_referrals", ["referred_user_id"])

    op.create_table(
        "referral_rewards",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("referral_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("student_referrals.id", ondelete="CASCADE"), nullable=False),
        sa.Column("referrer_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("currency", sa.String(length=10), nullable=False),
        sa.Column("reward_status", sa.String(length=30), nullable=False, server_default="pending_credit"),
        sa.Column("credited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("referral_id", name="uq_referral_reward_referral"),
    )
    op.create_index("ix_referral_rewards_referral_id", "referral_rewards", ["referral_id"])
    op.create_index("ix_referral_rewards_referrer_user_id", "referral_rewards", ["referrer_user_id"])

    op.create_table(
        "referral_transactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("referral_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("student_referrals.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reward_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("referral_rewards.id", ondelete="SET NULL"), nullable=True),
        sa.Column("transaction_type", sa.String(length=30), nullable=False),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("currency", sa.String(length=10), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_referral_transactions_referral_id", "referral_transactions", ["referral_id"])
    op.create_index("ix_referral_transactions_reward_id", "referral_transactions", ["reward_id"])


def downgrade() -> None:
    op.drop_table("referral_transactions")
    op.drop_table("referral_rewards")
    op.drop_table("student_referrals")
    op.drop_table("student_referral_codes")
    op.drop_column("mentorship_bookings", "completed_at")
