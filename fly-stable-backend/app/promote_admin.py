import argparse
import secrets

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models.admin_access import SuperAdmin
from app.models.admin_user import AdminUser
from app.services.auth_service import password_hash


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Create a Super Admin account (separate from any student account with the same email). "
            "The new Super Admin sets a password with 'Set up or reset password' on the admin login page."
        )
    )
    parser.add_argument("email", help="Email address for the Super Admin account")
    parser.add_argument("--name", default="Super Admin", help="Display name (default: Super Admin)")
    args = parser.parse_args()
    email = args.email.strip().lower()
    name = args.name.strip()
    if "@" not in email:
        parser.error("provide a valid email address")
    if len(name) < 2:
        parser.error("provide a name of at least 2 characters")

    with SessionLocal() as db:
        if db.scalar(select(AdminUser.id).where(AdminUser.email == email).with_for_update()):
            parser.error("an administrator account with that email already exists")
        # A random password nobody knows: the owner proves the email with a code and sets their own.
        account = AdminUser(
            name=name,
            email=email,
            password_hash=password_hash.hash(secrets.token_urlsafe(48)),
            admin_role="super_admin",
            email_verified=False,
        )
        db.add(account)
        db.flush()
        db.add(SuperAdmin(user_id=account.id, is_active=True))
        db.commit()

    print(f"Created Super Admin {email}. Open /admin/login and choose 'Set up or reset password'.")


if __name__ == "__main__":
    main()
