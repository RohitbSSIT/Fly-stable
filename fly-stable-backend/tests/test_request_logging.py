"""Request IDs, access logs and structured (JSON) log lines."""

import json
import logging
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError, ProgrammingError

from app.core.logging import JsonFormatter, RequestIdFilter, request_id_var
from app.main import app, check_database_schema


class RequestIdTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app, raise_server_exceptions=False)

    def test_each_response_carries_a_request_id(self) -> None:
        first = self.client.get("/health").headers["X-Request-ID"]
        second = self.client.get("/health").headers["X-Request-ID"]
        self.assertRegex(first, r"^[0-9a-f]{32}$")
        self.assertNotEqual(first, second)

    def test_a_well_formed_incoming_id_is_kept_and_others_replaced(self) -> None:
        kept = self.client.get("/health", headers={"X-Request-ID": "lb-1234abcd"})
        self.assertEqual(kept.headers["X-Request-ID"], "lb-1234abcd")
        for bad in ("short", "has spaces in it", "x" * 65, "<script>alert(1)</script>"):
            with self.subTest(bad):
                replaced = self.client.get("/health", headers={"X-Request-ID": bad})
                self.assertRegex(replaced.headers["X-Request-ID"], r"^[0-9a-f]{32}$")

    def test_access_log_has_path_status_and_id_but_no_query_string(self) -> None:
        with self.assertLogs("app.access", "INFO") as logs:
            response = self.client.get("/health?token=secret-value", headers={"Authorization": "Bearer secret-token"})
        record = logs.records[0]
        self.assertEqual((record.method, record.path, record.status), ("GET", "/health", 200))
        self.assertGreaterEqual(record.duration_ms, 0)
        line = logs.output[0]
        self.assertNotIn("secret", line)
        RequestIdFilter().filter(record)  # outside the request the ID is back to "-"
        self.assertEqual(record.request_id, "-")
        self.assertTrue(response.headers["X-Request-ID"])

    def test_unexpected_errors_return_json_with_the_request_id(self) -> None:
        with (
            patch("app.api.subscriptions.subscription_service.list_active_plans", side_effect=RuntimeError("boom")),
            self.assertLogs("app.main", "ERROR") as logs,
        ):
            response = self.client.get("/api/plans", headers={"Origin": "http://localhost:5173"})
        self.assertEqual(response.status_code, 500)
        body = response.json()
        self.assertEqual(body["request_id"], response.headers["X-Request-ID"])
        self.assertNotIn("boom", body["detail"])
        self.assertEqual(response.headers["access-control-allow-origin"], "http://localhost:5173")
        self.assertIn("Unhandled error on GET /api/plans", logs.output[0])

    def test_database_errors_include_the_request_id(self) -> None:
        error = OperationalError("SELECT 1", {}, Exception("connection refused"))
        with patch("app.api.subscriptions.subscription_service.list_active_plans", side_effect=error), self.assertLogs("app.main", "ERROR"):
            response = self.client.get("/api/plans")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["request_id"], response.headers["X-Request-ID"])

    def test_a_missing_table_points_to_the_migrations(self) -> None:
        driver_error = Exception({"S": "ERROR", "C": "42P01", "M": 'relation "plans" does not exist'})
        error = ProgrammingError("SELECT ...", {}, driver_error)
        with patch("app.api.subscriptions.subscription_service.list_active_plans", side_effect=error), self.assertLogs("app.main", "ERROR") as logs:
            response = self.client.get("/api/plans")
        self.assertEqual(response.status_code, 500)
        self.assertIn("ProgrammingError (SQLSTATE 42P01)", logs.output[0])
        self.assertIn("alembic upgrade head", logs.output[0])
        self.assertNotIn("relation", logs.output[0])


class SchemaCheckTests(unittest.TestCase):
    def test_pending_migrations_are_reported_at_startup(self) -> None:
        with patch("app.main.pending_migrations", return_value=(None, "abc123")), self.assertLogs("app.main", "WARNING") as logs:
            check_database_schema()
        self.assertIn("none (empty database)", logs.output[0])
        self.assertIn("alembic upgrade head", logs.output[0])

    def test_an_unreachable_database_does_not_stop_startup(self) -> None:
        error = OperationalError("SELECT 1", {}, Exception("connection refused"))
        with patch("app.main.pending_migrations", side_effect=error), self.assertLogs("app.main", "WARNING") as logs:
            check_database_schema()
        self.assertIn("not reachable", logs.output[0])

    def test_an_up_to_date_schema_logs_nothing(self) -> None:
        with patch("app.main.pending_migrations", return_value=("abc123", "abc123")), self.assertNoLogs("app.main", "WARNING"):
            check_database_schema()


class JsonFormatterTests(unittest.TestCase):
    def test_json_lines_include_request_id_and_access_fields(self) -> None:
        token = request_id_var.set("req-12345678")
        try:
            record = logging.LogRecord("app.access", logging.INFO, __file__, 1, "%s %s", ("GET", "/x"), None)
            record.status, record.path = 200, "/x"
            RequestIdFilter().filter(record)
        finally:
            request_id_var.reset(token)
        line = json.loads(JsonFormatter().format(record))
        self.assertEqual(
            (line["level"], line["logger"], line["message"], line["request_id"], line["status"], line["path"]),
            ("INFO", "app.access", "GET /x", "req-12345678", 200, "/x"),
        )
        self.assertNotIn("method", line)
