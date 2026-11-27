"""Notification emails go out only after a commit, off the request thread, and never raise."""

import unittest
from unittest.mock import MagicMock, patch

from sqlalchemy import text

from app.core.config import settings
from app.core.email import EmailDeliveryError
from app.services import notification_service
from app.services.notification_service import Email
from tests.postgres_support import PostgresTestCase, requires_postgres

SMTP = {"SMTP_HOST": "smtp.example.com", "SMTP_USER": "sender@example.com", "SMTP_PASSWORD": "placeholder", "SMTP_FROM": "sender@example.com"}
NO_SMTP = {name: None for name in SMTP}


class DispatchTests(unittest.TestCase):
    def test_development_without_smtp_prints_the_email(self) -> None:
        with patch.multiple(settings, APP_ENV="development", **NO_SMTP), patch("builtins.print") as printed:
            notification_service.dispatch(Email("a@example.com", "Subject", "Body"))
        self.assertIn("Subject: Subject", " ".join(str(call.args[0]) for call in printed.call_args_list))

    def test_production_without_smtp_only_logs(self) -> None:
        with patch.multiple(settings, APP_ENV="production", **NO_SMTP), self.assertLogs("app.services.notification_service", "WARNING"):
            notification_service.dispatch(Email("a@example.com", "Subject", "Body"))

    def test_smtp_sending_runs_in_the_background_and_failures_are_logged(self) -> None:
        executor = MagicMock()
        with patch.multiple(settings, **SMTP), patch.object(notification_service, "_executor", executor):
            notification_service.dispatch(Email("a@example.com", "Subject", "Body"))
        task, email = executor.submit.call_args.args
        with patch("app.services.notification_service.send_email", side_effect=EmailDeliveryError("down")), self.assertLogs(
            "app.services.notification_service", "WARNING"
        ):
            task(email)  # does not raise


@requires_postgres
class AfterCommitTests(PostgresTestCase):
    def test_emails_wait_for_commit_and_are_dropped_on_rollback(self) -> None:
        from app.core.database import SessionLocal

        with SessionLocal() as db:
            notification_service.queue_email(db, "a@example.com", "Rolled back", "Body")
            db.execute(text("SELECT 1"))
            db.rollback()
            notification_service.queue_email(db, "a@example.com", "Committed", "Body")
            self.assertEqual(self.emails, [])
            db.commit()
            db.commit()  # a second commit does not resend
        self.assertEqual([email.subject for email in self.emails], ["Committed"])
