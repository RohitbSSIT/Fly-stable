"""Keep administrator accounts in admin_users, apart from student accounts in users.

Existing administrators move with their ids, names, emails, password hashes and verification state,
so sign-in keeps working and every "created by" reference stays valid. Their sessions and email codes
move with them. Student records owned by a former combined account move to a separate student
account with verified contact information and an independent password reset.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "14590fa20dad"
down_revision = "f324ad629dd2"
branch_labels = None
depends_on = None

# Columns written only by administrators: (table, column, ondelete).
_ADMIN_COLUMNS = (
    ("books", "created_by", None),
    ("mock_exam_configurations", "updated_by", "SET NULL"),
    ("mock_exams", "created_by", None),
    ("mock_exams", "updated_by", None),
    ("module_content_blocks", "created_by", None),
    ("module_content_blocks", "updated_by", None),
    ("modules", "created_by", None),
    ("modules", "updated_by", None),
    ("news", "created_by", None),
    ("news", "updated_by", None),
    ("psychometric_assessments", "created_by", "SET NULL"),
    ("questions", "created_by", None),
    ("questions", "updated_by", None),
    ("rental_products", "created_by", None),
    ("rental_products", "updated_by", None),
    ("study_materials", "created_by", None),
    ("study_materials", "updated_by", None),
    ("subjects", "created_by", None),
    ("subjects", "updated_by", None),
)
# Student references that follow the student side of a former combined account.
_STUDENT_COLUMNS = (
    ("entitlements", "user_id"),
    ("exam_attempts", "student_id"),
    ("kyc_documents", "user_id"),
    ("mentorship_bookings", "student_id"),
    ("mock_exam_attempts", "student_id"),
    ("oauth_identities", "user_id"),
    ("orders", "user_id"),
    ("payments", "user_id"),
    ("practice_answers", "user_id"),
    ("psychometric_attempts", "student_id"),
    ("rental_orders", "student_id"),
    ("student_profiles", "user_id"),
    ("study_progress", "user_id"),
    ("subscriptions", "user_id"),
)
_ADMINS = "SELECT id FROM users WHERE role = 'admin'"
_ROLE_TABLES = (("super_admins", "fk_super_admins_identity"), ("admins", "fk_admins_identity"))


def _foreign_key(table: str, column: str, referred: str) -> str:
    for fk in sa.inspect(op.get_bind()).get_foreign_keys(table):
        if fk["constrained_columns"] == [column] and fk["referred_table"] == referred:
            return fk["name"]
    raise RuntimeError(f"No foreign key from {table}.{column} to {referred}.")


def _retarget(table: str, column: str, old: str, new: str, ondelete: str | None, name: str | None = None) -> None:
    op.drop_constraint(_foreign_key(table, column, old), table, type_="foreignkey")
    op.create_foreign_key(name or f"{table}_{column}_fkey", table, new, [column], ["id"], ondelete=ondelete)


def _stop_if(query: str, message: str) -> None:
    rows = op.get_bind().execute(sa.text(query)).scalars().all()
    if rows:
        raise RuntimeError(f"{message}: {', '.join(str(row) for row in rows)}")


def _prepare_student_accounts() -> None:
    # Prevent student records from being added under the old IDs while ownership moves.
    tables = ", ".join(table for table, _ in _STUDENT_COLUMNS)
    op.execute(f"LOCK TABLE users, {tables} IN SHARE ROW EXCLUSIVE MODE")
    has_student_data = " OR ".join(
        f"EXISTS (SELECT 1 FROM {table} WHERE {column} = u.id)" for table, column in _STUDENT_COLUMNS
    )
    op.execute(f"""
        CREATE TEMP TABLE legacy_student_owners ON COMMIT DROP AS
        SELECT u.id AS admin_id, gen_random_uuid() AS student_id
        FROM users u WHERE u.role = 'admin' AND ({has_student_data})
    """)
    _stop_if(
        """
        SELECT u.id FROM users u JOIN legacy_student_owners m ON m.admin_id = u.id
        WHERE btrim(u.email) = '' OR btrim(coalesce(u.phone, '')) = ''
           OR NOT u.email_verified OR NOT u.phone_verified
        """,
        "Administrator accounts with student records need a verified email and phone",
    )
    _stop_if(
        """
        SELECT u.id FROM users u
        JOIN legacy_student_owners m ON m.admin_id = u.id
        JOIN users s ON s.role <> 'admin' AND lower(btrim(s.email)) = lower(btrim(u.email))
        """,
        "Administrator accounts with student records already have a matching student email",
    )


def _move_student_records() -> None:
    # admin_users already holds the original contacts. Free the unique values in users
    # while keeping the original row available until all foreign keys have been moved.
    op.execute("""
        UPDATE users u SET email = m.student_id::text || '@alembic.invalid', phone = NULL
        FROM legacy_student_owners m WHERE u.id = m.admin_id
    """)
    op.execute("""
        INSERT INTO users (id, name, email, phone, password_hash, role, status,
                           email_verified, phone_verified, created_at, updated_at)
        SELECT m.student_id, a.name, a.email, a.phone, '!', 'student', a.status,
               true, true, a.created_at, a.updated_at
        FROM legacy_student_owners m JOIN admin_users a ON a.id = m.admin_id
    """)
    for table, column in _STUDENT_COLUMNS:
        op.execute(f"""
            UPDATE {table} AS record SET {column} = m.student_id
            FROM legacy_student_owners m WHERE record.{column} = m.admin_id
        """)


def upgrade() -> None:
    _prepare_student_accounts()
    _stop_if(
        "SELECT lower(btrim(email)) FROM users WHERE role = 'admin' GROUP BY 1 HAVING count(*) > 1",
        "Administrator emails must be unique ignoring case and spaces",
    )

    op.create_table(
        "admin_users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("phone", sa.String(20)),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("admin_role", sa.String(30)),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("last_login_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_admin_users_email"),
        sa.CheckConstraint(
            "admin_role IS NULL OR admin_role IN ('super_admin', 'sub_admin')", name="ck_admin_users_role"
        ),
        sa.CheckConstraint("status IN ('active', 'inactive', 'suspended')", name="ck_admin_users_status"),
        sa.UniqueConstraint("email", name="uq_admin_users_email"),
        sa.UniqueConstraint("id", "admin_role", name="uq_admin_users_id_role"),
    )
    op.execute("""
        INSERT INTO admin_users (id, name, email, phone, password_hash, admin_role, status,
                                 email_verified, last_login_at, created_at, updated_at)
        SELECT id, name, lower(btrim(email)), phone, password_hash, admin_kind, status,
               email_verified, last_login_at, created_at, updated_at
        FROM users WHERE role = 'admin'
    """)

    op.create_table(
        "admin_refresh_tokens",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("admin_user_id", sa.Uuid(), sa.ForeignKey("admin_users.id"), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("device_info", sa.Text()),
        sa.Column("ip_address", postgresql.INET()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_admin_refresh_tokens_token_hash"),
    )
    op.create_index("ix_admin_refresh_tokens_admin_user_id", "admin_refresh_tokens", ["admin_user_id"])
    op.execute(f"""
        INSERT INTO admin_refresh_tokens (id, admin_user_id, token_hash, expires_at, revoked_at,
                                          device_info, ip_address, created_at)
        SELECT id, user_id, token_hash, expires_at, revoked_at, device_info, ip_address, created_at
        FROM refresh_tokens WHERE session_scope = 'admin' AND user_id IN ({_ADMINS})
    """)
    op.execute(f"DELETE FROM refresh_tokens WHERE user_id IN ({_ADMINS})")

    op.add_column("otp_verifications", sa.Column("admin_user_id", sa.Uuid()))
    op.alter_column("otp_verifications", "user_id", existing_type=sa.Uuid(), nullable=True)
    op.execute(f"""
        UPDATE otp_verifications SET admin_user_id = user_id, user_id = NULL WHERE user_id IN ({_ADMINS})
    """)
    op.create_foreign_key(
        "otp_verifications_admin_user_id_fkey", "otp_verifications", "admin_users", ["admin_user_id"], ["id"]
    )
    op.create_index("ix_otp_verifications_admin_user_id", "otp_verifications", ["admin_user_id"])
    op.create_check_constraint(
        "ck_otp_verifications_owner", "otp_verifications", "(user_id IS NULL) <> (admin_user_id IS NULL)"
    )

    op.add_column("rental_status_history", sa.Column("changed_by_admin_id", sa.Uuid()))
    op.execute(f"""
        UPDATE rental_status_history SET changed_by_admin_id = changed_by, changed_by = NULL
        WHERE changed_by IN ({_ADMINS})
    """)
    op.create_foreign_key(
        "rental_status_history_changed_by_admin_id_fkey", "rental_status_history", "admin_users",
        ["changed_by_admin_id"], ["id"],
    )

    for table, column, ondelete in _ADMIN_COLUMNS:
        # Anything not written by an administrator cannot be attributed to one.
        op.execute(f"UPDATE {table} SET {column} = NULL WHERE {column} NOT IN (SELECT id FROM admin_users)")
        _retarget(table, column, "users", "admin_users", ondelete)
    _retarget(
        "admin_access_requests", "applicant_user_id", "users", "admin_users", None, "fk_admin_requests_applicant"
    )
    for table, name in _ROLE_TABLES:
        op.drop_constraint(name, table, type_="foreignkey")
        op.create_foreign_key(name, table, "admin_users", ["user_id", "role"], ["id", "admin_role"])

    _move_student_records()
    op.execute("DELETE FROM users WHERE role = 'admin'")
    op.drop_index("uq_users_admin_email", table_name="users")
    op.drop_constraint("uq_users_id_admin_kind", "users", type_="unique")
    op.drop_constraint("ck_users_admin_kind", "users", type_="check")
    op.drop_column("users", "admin_kind")


def downgrade() -> None:
    _stop_if(
        "SELECT a.email FROM admin_users a JOIN users u ON lower(btrim(u.email)) = a.email",
        "These emails have both a student and an administrator account and cannot share the users table",
    )
    op.add_column("users", sa.Column("admin_kind", sa.String(30)))
    op.create_check_constraint(
        "ck_users_admin_kind", "users",
        "admin_kind IS NULL OR (role = 'admin' AND admin_kind IN ('super_admin', 'sub_admin'))",
    )
    op.create_unique_constraint("uq_users_id_admin_kind", "users", ["id", "admin_kind"])
    op.create_index(
        "uq_users_admin_email", "users", [sa.text("lower(btrim(email))")], unique=True,
        postgresql_where=sa.text("admin_kind IS NOT NULL"),
    )
    # users.phone is unique: a phone already used by a student, or by an earlier administrator, is dropped.
    op.execute("""
        INSERT INTO users (id, name, email, phone, password_hash, role, admin_kind, phone_verified,
                           email_verified, status, last_login_at, created_at, updated_at)
        SELECT a.id, a.name, a.email,
               CASE WHEN a.phone_rank = 1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.phone = a.phone)
                    THEN a.phone END,
               a.password_hash, 'admin', a.admin_role, false, a.email_verified, a.status, a.last_login_at,
               a.created_at, a.updated_at
        FROM (
            SELECT *, row_number() OVER (PARTITION BY phone ORDER BY created_at, id) AS phone_rank
            FROM admin_users
        ) a
    """)

    for table, name in _ROLE_TABLES:
        op.drop_constraint(name, table, type_="foreignkey")
        op.create_foreign_key(name, table, "users", ["user_id", "role"], ["id", "admin_kind"])
    _retarget(
        "admin_access_requests", "applicant_user_id", "admin_users", "users", None, "fk_admin_requests_applicant"
    )
    for table, column, ondelete in _ADMIN_COLUMNS:
        _retarget(table, column, "admin_users", "users", ondelete)

    op.drop_constraint(
        "rental_status_history_changed_by_admin_id_fkey", "rental_status_history", type_="foreignkey"
    )
    op.execute("""
        UPDATE rental_status_history SET changed_by = changed_by_admin_id WHERE changed_by_admin_id IS NOT NULL
    """)
    op.drop_column("rental_status_history", "changed_by_admin_id")

    op.drop_constraint("ck_otp_verifications_owner", "otp_verifications", type_="check")
    op.drop_index("ix_otp_verifications_admin_user_id", table_name="otp_verifications")
    op.drop_constraint("otp_verifications_admin_user_id_fkey", "otp_verifications", type_="foreignkey")
    op.execute("UPDATE otp_verifications SET user_id = admin_user_id WHERE admin_user_id IS NOT NULL")
    op.drop_column("otp_verifications", "admin_user_id")
    op.alter_column("otp_verifications", "user_id", existing_type=sa.Uuid(), nullable=False)

    op.execute("""
        INSERT INTO refresh_tokens (id, user_id, token_hash, session_scope, expires_at, revoked_at,
                                    device_info, ip_address, created_at)
        SELECT id, admin_user_id, token_hash, 'admin', expires_at, revoked_at, device_info, ip_address, created_at
        FROM admin_refresh_tokens
    """)
    op.drop_index("ix_admin_refresh_tokens_admin_user_id", table_name="admin_refresh_tokens")
    op.drop_table("admin_refresh_tokens")
    op.drop_table("admin_users")
