"""Shared setup for tests that run the real API against a disposable PostgreSQL database.

These tests are skipped unless FLY_STABLE_TEST_DATABASE=1 is set and the DB_* settings
point to a database whose name contains "test" (so RDS or any real database is never wiped).
They also refuse any server but this machine: the schema is dropped and recreated, so a hosted
database (Neon, RDS, ...) is used only with FLY_STABLE_TEST_DATABASE_REMOTE=1 and a throwaway database.

    $env:FLY_STABLE_TEST_DATABASE = "1"; $env:DB_NAME = "flystable_test"
    python -m unittest discover -s tests -v
"""

import os
import unittest
from unittest.mock import patch

from sqlalchemy import text

from app.core.config import settings
from app.services.auth_service import password_hash

ENABLED = os.getenv("FLY_STABLE_TEST_DATABASE") == "1"
ALLOW_REMOTE = os.getenv("FLY_STABLE_TEST_DATABASE_REMOTE") == "1"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
requires_postgres = unittest.skipUnless(
    ENABLED, "Set FLY_STABLE_TEST_DATABASE=1 and point DB_* at a disposable test database."
)

PASSWORD = "Synthetic-Test-Pass-42"


class PostgresTestCase(unittest.TestCase):
    """Migrates a fresh schema once per class and empties every table before each test."""

    @classmethod
    def setUpClass(cls) -> None:
        if "test" not in settings.DB_NAME.lower():
            raise RuntimeError("Refusing to run: DB_NAME must contain 'test'.")
        if settings.DB_HOST.lower().endswith(".rds.amazonaws.com"):
            raise RuntimeError("Refusing to run against AWS RDS; use a local test database.")
        if settings.DB_HOST.lower() not in LOCAL_HOSTS and not ALLOW_REMOTE:
            raise RuntimeError(
                "Refusing to drop the schema on a remote database; use a local test database "
                "or set FLY_STABLE_TEST_DATABASE_REMOTE=1 for a throwaway one."
            )

        from alembic import command
        from alembic.config import Config
        from fastapi.testclient import TestClient

        from app.core.database import engine
        from app.main import app

        with engine.begin() as connection:
            connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
        command.upgrade(Config("alembic.ini"), "head")
        cls.engine = engine
        cls.client = TestClient(app)

    def setUp(self) -> None:
        with self.engine.begin() as connection:
            tables = connection.execute(
                text(
                    "SELECT string_agg(quote_ident(tablename), ', ') FROM pg_tables "
                    "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                )
            ).scalar_one()
            connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))

        # Capture OTP codes instead of sending email/SMS.
        self.codes: dict[str, str] = {}
        delivery = patch(
            "app.services.otp_service._deliver",
            side_effect=lambda channel, purpose, destination, code: self.codes.__setitem__(
                f"{channel}:{purpose}:{destination}", code
            ),
        )
        delivery.start()
        self.addCleanup(delivery.stop)

        # Capture notification emails (sent after commit) instead of sending them.
        self.emails = []
        emails = patch("app.services.notification_service.dispatch", side_effect=self.emails.append)
        emails.start()
        self.addCleanup(emails.stop)

    # ------------------------------------------------------------ helpers

    def api(self, method: str, path: str, token: str | None = None, **kwargs):
        headers = kwargs.pop("headers", {})
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return self.client.request(method, path, headers=headers, **kwargs)

    def ok(self, response, status_code: int = 200):
        self.assertEqual(response.status_code, status_code, response.text)
        return response.json() if response.content else None

    def register(self, email: str, phone: str, *, admin: bool = False) -> str:
        """Create a verified student, or (admin=True) a Super Admin account, and return its token."""
        if admin:
            # Administrators have their own accounts (admin_users), separate from students.
            with self.engine.begin() as connection:
                connection.execute(
                    text(
                        "INSERT INTO admin_users (id, name, email, phone, password_hash, admin_role, status, "
                        "email_verified, created_at, updated_at) VALUES (gen_random_uuid(), 'Test Admin', "
                        ":email, :phone, :password, 'super_admin', 'active', true, now(), now())"
                    ),
                    {"email": email.lower(), "phone": phone, "password": password_hash.hash(PASSWORD)},
                )
                connection.execute(
                    text(
                        "INSERT INTO super_admins (id, user_id, is_active) "
                        "SELECT gen_random_uuid(), id, true FROM admin_users WHERE email = :email"
                    ),
                    {"email": email.lower()},
                )
            return self.login(email, admin=True)
        self.ok(
            self.api(
                "POST",
                "/api/auth/signup",
                json={
                    "name": "Test User",
                    "email": email,
                    "phone": phone,
                    "password": PASSWORD,
                    "password_confirmation": PASSWORD,
                },
            ),
            201,
        )
        for channel, destination in (("email", email), ("phone", phone)):
            self.ok(
                self.api(
                    "POST",
                    f"/api/otp/{channel}/verify",
                    json={
                        "destination": destination,
                        "purpose": "registration",
                        "code": self.codes[f"{channel}:registration:{destination}"],
                    },
                )
            )
        return self.login(email)

    def login(self, identifier: str, password: str = PASSWORD, *, admin: bool = False) -> str:
        response = self.api(
            "POST", "/api/admin/login" if admin else "/api/auth/login",
            data={"username": identifier, "password": password},
        )
        return self.ok(response)["access_token"]

    def sql(self, statement: str, **params):
        with self.engine.begin() as connection:
            return connection.execute(text(statement), params)
