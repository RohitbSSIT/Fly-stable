"""Store Sub Admin account state separately."""

from alembic import op
import sqlalchemy as sa


revision = "eb563d2e6189"
down_revision = "d8c259ce04a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_unique_constraint("uq_admin_account_id_role", "admin_accounts", ["id", "role"])
    op.create_table(
        "sub_admin_accounts",
        sa.Column("admin_account_id", sa.Uuid(), primary_key=True),
        sa.Column("role", sa.String(30), nullable=False, server_default="sub_admin"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("role = 'sub_admin'", name="ck_sub_admin_account_role"),
        sa.ForeignKeyConstraint(
            ["admin_account_id", "role"], ["admin_accounts.id", "admin_accounts.role"],
            name="fk_sub_admin_account_role",
        ),
    )
    op.execute(
        "INSERT INTO sub_admin_accounts (admin_account_id, is_active) "
        "SELECT id, is_active FROM admin_accounts WHERE role = 'sub_admin'"
    )
    op.execute("UPDATE admin_accounts SET is_active = false WHERE role = 'sub_admin' AND is_active")
    op.create_check_constraint(
        "ck_admin_account_super_active", "admin_accounts", "role = 'super_admin' OR NOT is_active"
    )
    op.drop_constraint("admin_access_requests_admin_account_id_fkey", "admin_access_requests", type_="foreignkey")
    op.create_foreign_key(
        "fk_admin_request_sub_admin", "admin_access_requests", "sub_admin_accounts",
        ["admin_account_id"], ["admin_account_id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_admin_request_sub_admin", "admin_access_requests", type_="foreignkey")
    op.create_foreign_key(
        "admin_access_requests_admin_account_id_fkey", "admin_access_requests", "admin_accounts",
        ["admin_account_id"], ["id"],
    )
    op.drop_constraint("ck_admin_account_super_active", "admin_accounts", type_="check")
    op.execute(
        "UPDATE admin_accounts AS account SET is_active = sub_admin.is_active "
        "FROM sub_admin_accounts AS sub_admin WHERE account.id = sub_admin.admin_account_id"
    )
    op.drop_table("sub_admin_accounts")
    op.drop_constraint("uq_admin_account_id_role", "admin_accounts", type_="unique")
