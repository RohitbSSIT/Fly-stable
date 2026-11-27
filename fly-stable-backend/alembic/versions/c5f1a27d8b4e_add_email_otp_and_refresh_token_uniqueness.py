"""add email OTP, unique refresh token hashes, and login throttling

Revision ID: c5f1a27d8b4e
Revises: 67cdb392306b
Create Date: 2026-10-15 14:22:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c5f1a27d8b4e"
down_revision: Union[str, Sequence[str], None] = "6bebef8f215c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "otp_verifications",
        sa.Column("email", sa.String(length=255), nullable=True),
    )
    op.create_unique_constraint(
        "uq_refresh_tokens_token_hash",
        "refresh_tokens",
        ["token_hash"],
    )
    op.create_table(
        "login_attempts",
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("key_hash"),
    )


def downgrade() -> None:
    op.drop_table("login_attempts")
    op.drop_constraint(
        "uq_refresh_tokens_token_hash",
        "refresh_tokens",
        type_="unique",
    )
    op.execute(
        "UPDATE otp_verifications "
        "SET expires_at = CURRENT_TIMESTAMP "
        "WHERE email IS NOT NULL"
    )
    op.drop_column("otp_verifications", "email")
