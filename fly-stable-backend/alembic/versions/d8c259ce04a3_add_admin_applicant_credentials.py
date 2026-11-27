"""Link access requests to the applicant's authentication identity."""

from alembic import op
import sqlalchemy as sa

revision = "d8c259ce04a3"
down_revision = "ba71e8f6db32"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("admin_access_requests", sa.Column("applicant_user_id", sa.Uuid()))
    op.add_column("admin_access_requests", sa.Column("phone", sa.String(20)))
    op.add_column("admin_access_requests", sa.Column("email_verified_at", sa.DateTime(timezone=True)))
    op.create_foreign_key(
        "fk_admin_requests_applicant", "admin_access_requests", "users", ["applicant_user_id"], ["id"]
    )
    op.create_unique_constraint("uq_admin_requests_applicant", "admin_access_requests", ["applicant_user_id"])
    op.execute(
        """
        INSERT INTO admin_notifications (id, recipient_id, request_id, created_at)
        SELECT gen_random_uuid(), account.id, request.id, request.submitted_at
        FROM admin_accounts account
        JOIN users identity ON identity.id = account.user_id
        CROSS JOIN admin_access_requests request
        WHERE account.role = 'super_admin' AND account.is_active
          AND identity.role = 'admin' AND identity.status = 'active'
          AND request.status = 'Pending'
        ON CONFLICT (recipient_id, request_id) DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_constraint("uq_admin_requests_applicant", "admin_access_requests", type_="unique")
    op.drop_constraint("fk_admin_requests_applicant", "admin_access_requests", type_="foreignkey")
    op.drop_column("admin_access_requests", "email_verified_at")
    op.drop_column("admin_access_requests", "phone")
    op.drop_column("admin_access_requests", "applicant_user_id")
