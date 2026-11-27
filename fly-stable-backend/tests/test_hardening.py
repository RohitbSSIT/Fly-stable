import importlib
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

import app.main
from app.api.deps import get_current_admin_user, get_db
from app.core.config import settings
from tests.postgres_support import PostgresTestCase, requires_postgres


class ProductionSettingsTests(unittest.TestCase):
    def reload_app(self, **overrides):
        """Rebuild the FastAPI app as it would start with these settings."""
        with patch.multiple(settings, **overrides):
            module = importlib.reload(app.main)
        self.addCleanup(importlib.reload, app.main)
        return module.app

    def test_docs_are_hidden_in_production_and_hosts_are_checked(self) -> None:
        production = self.reload_app(APP_ENV="production", OTP_DELIVERY_MODE="sms", ALLOWED_HOSTS="api.flystable.com")
        client = TestClient(production, base_url="http://api.flystable.com")
        self.assertEqual(client.get("/docs").status_code, 404)
        self.assertEqual(client.get("/openapi.json").status_code, 404)
        self.assertEqual(client.get("/health").status_code, 200)
        other_host = TestClient(production, base_url="http://evil.example")
        self.assertEqual(other_host.get("/health").status_code, 400)

    def test_docs_are_available_in_development(self) -> None:
        self.assertEqual(TestClient(app.main.app).get("/docs").status_code, 200)


class DatabaseErrorTests(unittest.TestCase):
    def test_database_errors_return_a_generic_message(self) -> None:
        def broken_db():
            raise OperationalError("SELECT secret FROM users", {"email": "a@b.c"}, Exception("down"))
            yield  # pragma: no cover

        application = app.main.app
        application.dependency_overrides[get_db] = broken_db
        application.dependency_overrides[get_current_admin_user] = lambda: None
        self.addCleanup(application.dependency_overrides.clear)

        response = TestClient(application, raise_server_exceptions=False).get("/api/orders/admin")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(
            response.json(),
            {"detail": "A database error occurred.", "request_id": response.headers["X-Request-ID"]},
        )
        self.assertNotIn("secret", response.text)


class PaginationLimitTests(unittest.TestCase):
    def test_list_endpoints_reject_oversized_pages(self) -> None:
        application = app.main.app
        application.dependency_overrides[get_db] = lambda: None
        application.dependency_overrides[get_current_admin_user] = lambda: None
        self.addCleanup(application.dependency_overrides.clear)
        client = TestClient(application)
        for path in ("/api/orders/admin", "/api/payments/admin", "/api/questions", "/api/entitlements/admin"):
            self.assertEqual(client.get(f"{path}?limit=201").status_code, 422, path)
            self.assertEqual(client.get(f"{path}?offset=-1").status_code, 422, path)


@requires_postgres
class PaginationTests(PostgresTestCase):
    def test_limit_and_offset_page_through_results(self) -> None:
        admin = self.register("admin@example.com", "9000000001", admin=True)
        subject = self.ok(self.api("POST", "/api/admin/subjects", admin, json={"name": "Law", "code": "LAW"}), 201)
        book = self.ok(self.api("POST", f"/api/admin/subjects/{subject['id']}/books", admin, json={"name": "Book"}), 201)
        module = self.ok(self.api("POST", f"/api/admin/books/{book['id']}/modules", admin, json={"title": "Module"}), 201)
        for number in range(3):
            self.ok(
                self.api("POST", "/api/questions", admin, json={"module_id": module["id"], "question_text": f"Q{number}"}),
                201,
            )
        first = self.ok(self.api("GET", "/api/questions?limit=2", admin))
        rest = self.ok(self.api("GET", "/api/questions?limit=2&offset=2", admin))
        self.assertEqual((len(first), len(rest)), (2, 1))
        self.assertFalse({q["id"] for q in first} & {q["id"] for q in rest})

    def test_status_check_constraints_reject_unknown_values(self) -> None:
        self.register("student@example.com", "9000000002")
        with self.assertRaises(Exception) as caught:
            self.sql("UPDATE users SET status = 'banana'")
        self.assertIn("ck_users_status", str(caught.exception))
