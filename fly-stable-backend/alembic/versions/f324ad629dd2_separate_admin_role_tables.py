"""Move administrator records into super_admins and admins."""

from alembic import op
import sqlalchemy as sa


revision = "f324ad629dd2"
down_revision = "eb563d2e6189"
branch_labels = None
depends_on = None


_REFERENCES = (
    ("admin_access_requests", "reviewer_id", "admin_access_requests_reviewer_id_fkey",
     "admin_accounts", "id", "fk_admin_request_reviewer", "super_admins"),
    ("admin_access_requests", "admin_account_id", "fk_admin_request_sub_admin",
     "sub_admin_accounts", "admin_account_id", "fk_admin_request_admin", "admins"),
    ("admin_notifications", "recipient_id", "admin_notifications_recipient_id_fkey",
     "admin_accounts", "id", "fk_admin_notification_recipient", "super_admins"),
)


def _create_role_table(table: str, role: str) -> None:
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False, unique=True),
        sa.Column("role", sa.String(30), nullable=False, server_default=role),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint(f"role = '{role}'", name=f"ck_{table}_role"),
        sa.ForeignKeyConstraint(
            ["user_id", "role"], ["users.id", "users.admin_kind"], name=f"fk_{table}_identity",
        ),
    )


def upgrade() -> None:
    # Do not replace an inconsistent legacy email with a different sign-in identity.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM admin_accounts a JOIN users u ON u.id = a.user_id
                WHERE a.email <> lower(btrim(u.email)) OR u.role <> 'admin'
            ) THEN
                RAISE EXCEPTION 'An administrator record does not match its authentication identity';
            END IF;
        END
        $$
    """)
    op.add_column("users", sa.Column("admin_kind", sa.String(30)))
    op.execute("UPDATE users u SET admin_kind = a.role FROM admin_accounts a WHERE a.user_id = u.id")
    op.create_check_constraint(
        "ck_users_admin_kind", "users",
        "admin_kind IS NULL OR (role = 'admin' AND admin_kind IN ('super_admin', 'sub_admin'))",
    )
    op.create_unique_constraint("uq_users_id_admin_kind", "users", ["id", "admin_kind"])
    op.create_index(
        "uq_users_admin_email", "users", [sa.text("lower(btrim(email))")], unique=True,
        postgresql_where=sa.text("admin_kind IS NOT NULL"),
    )
    _create_role_table("super_admins", "super_admin")
    _create_role_table("admins", "sub_admin")
    op.execute("""
        INSERT INTO super_admins (id, user_id, is_active)
        SELECT id, user_id, is_active FROM admin_accounts WHERE role = 'super_admin'
    """)
    op.execute("""
        INSERT INTO admins (id, user_id, is_active)
        SELECT a.id, a.user_id, coalesce(s.is_active, false)
        FROM admin_accounts a LEFT JOIN sub_admin_accounts s ON s.admin_account_id = a.id
        WHERE a.role = 'sub_admin'
    """)
    for table, column, old_fk, _, _, new_fk, role_table in _REFERENCES:
        op.drop_constraint(old_fk, table, type_="foreignkey")
        op.create_foreign_key(new_fk, table, role_table, [column], ["id"])
    op.drop_table("sub_admin_accounts")
    op.drop_table("admin_accounts")


def downgrade() -> None:
    op.create_table(
        "admin_accounts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False, unique=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("role", sa.String(30), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("role IN ('super_admin', 'sub_admin')", name="ck_admin_account_role"),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_admin_account_email"),
        sa.CheckConstraint("role = 'super_admin' OR NOT is_active", name="ck_admin_account_super_active"),
        sa.UniqueConstraint("id", "role", name="uq_admin_account_id_role"),
    )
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
    op.execute("""
        INSERT INTO admin_accounts (id, user_id, email, role, is_active)
        SELECT s.id, s.user_id, lower(btrim(u.email)), s.role, s.is_active
        FROM super_admins s JOIN users u ON u.id = s.user_id
        UNION ALL
        SELECT a.id, a.user_id, lower(btrim(u.email)), a.role, false
        FROM admins a JOIN users u ON u.id = a.user_id
    """)
    op.execute("""
        INSERT INTO sub_admin_accounts (admin_account_id, is_active)
        SELECT id, is_active FROM admins
    """)
    for table, column, old_fk, old_table, old_column, new_fk, _ in _REFERENCES:
        op.drop_constraint(new_fk, table, type_="foreignkey")
        op.create_foreign_key(old_fk, table, old_table, [column], [old_column])
    op.drop_table("admins")
    op.drop_table("super_admins")
    op.drop_index("uq_users_admin_email", table_name="users")
    op.drop_constraint("uq_users_id_admin_kind", "users", type_="unique")
    op.drop_constraint("ck_users_admin_kind", "users", type_="check")
    op.drop_column("users", "admin_kind")
