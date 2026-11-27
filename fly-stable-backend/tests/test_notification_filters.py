"""Notification Center filters on the server: categories, payment status, search and paging."""

import json
import uuid
from datetime import datetime, timedelta, timezone

from tests.postgres_support import PostgresTestCase, requires_postgres

STUDENT_INBOX = "/api/student/notifications"
ADMIN_INBOX = "/api/admin/notifications"


@requires_postgres
class NotificationFilterTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.student = self.register("filters-student@example.com", "9000000041")
        self.other = self.register("filters-other@example.com", "9000000042")
        self.admin = self.register("filters-admin@example.com", "9000000043", admin=True)
        self.student_id = self.ok(self.api("GET", "/api/auth/me", self.student))["id"]
        self.other_id = self.ok(self.api("GET", "/api/auth/me", self.other))["id"]
        self.admin_id = self.ok(self.api("GET", "/api/admin/me", self.admin))["user_id"]
        rows = [
            ("MENTORSHIP_CONFIRMED", "mentorship_booking", {"purpose_name": "Career Guidance"}),
            ("RENTAL_SHIPPED", "rental_order", {"order_number": "RENT-77", "payment_status": "not_required"}),
            ("SUBSCRIPTION_ACTIVATED", "subscription", {"plan_name": "Pro 100%", "payment_status": "paid"}),
            ("PAYMENT_FAILED", "payment", {"payment_status": "failed"}),
            ("APPLICATION_APPROVED", "student_application", {"application_status": "approved"}),
            ("MENTORSHIP_UPDATED", "mentorship_booking", {"purpose_name": "Interview Preparation"}),
        ]
        for minute, (event_type, entity_type, metadata) in enumerate(rows):
            self.student_note(self.student_id, event_type, entity_type, metadata, minute)
        self.student_note(self.other_id, "PAYMENT_FAILED", "payment", {"payment_status": "failed"}, 0)

    def student_note(self, recipient, event_type, entity_type, metadata, minute) -> None:
        entity = uuid.uuid4()
        self.sql(
            "INSERT INTO student_notifications (id, recipient_id, event_type, title, message, entity_type, entity_id, "
            "occurrence_id, metadata, created_at) VALUES (:id, :recipient, :event, :title, 'Message', :entity_type, "
            ":entity, :entity, CAST(:metadata AS jsonb), now() - make_interval(mins => :minutes))",
            id=uuid.uuid4(), recipient=recipient, event=event_type, title=event_type.replace("_", " ").title(),
            entity_type=entity_type, entity=entity, metadata=json.dumps(metadata), minutes=60 - minute,
        )

    def events(self, token, inbox=STUDENT_INBOX, **params) -> list[str]:
        query = "&".join(f"{name}={value}" for name, value in params.items())
        return [item["event_type"] for item in self.ok(self.api("GET", f"{inbox}?{query}", token))]

    def test_categories_payment_status_and_search_cover_the_whole_inbox(self) -> None:
        self.assertEqual(self.events(self.student, category="mentorship_booking"), ["MENTORSHIP_UPDATED", "MENTORSHIP_CONFIRMED"])
        self.assertEqual(self.events(self.student, category="rental_order"), ["RENTAL_SHIPPED"])
        self.assertEqual(self.events(self.student, category="subscription"), ["SUBSCRIPTION_ACTIVATED"])
        self.assertEqual(self.events(self.student, category="payment"), ["PAYMENT_FAILED"])
        self.assertEqual(self.events(self.student, category="approvals"), ["APPLICATION_APPROVED", "MENTORSHIP_CONFIRMED"])
        self.assertEqual(self.events(self.student, category="other"), [])  # every entry here has a group
        self.assertEqual(self.events(self.student, payment_status="failed"), ["PAYMENT_FAILED"])
        self.assertEqual(self.events(self.student, payment_status="paid"), ["SUBSCRIPTION_ACTIVATED"])
        self.assertEqual(self.events(self.student, payment_status="refunded"), [])
        self.assertEqual(self.events(self.student, q="interview"), ["MENTORSHIP_UPDATED"])
        self.assertEqual(self.events(self.student, q="RENT-77"), ["RENTAL_SHIPPED"])
        # "%" is a literal character, not a wildcard.
        self.assertEqual(self.events(self.student, q="100%25"), ["SUBSCRIPTION_ACTIVATED"])
        self.assertEqual(self.events(self.student, q="%25%25"), [])
        self.assertEqual(self.events(self.student, category="mentorship_booking", q="career"), ["MENTORSHIP_CONFIRMED"])
        bad = self.api("GET", f"{STUDENT_INBOX}?category=everything", self.student)
        self.assertEqual(bad.status_code, 422)

    def test_paging_returns_newest_first_without_overlap(self) -> None:
        first = self.ok(self.api("GET", f"{STUDENT_INBOX}?limit=4&offset=0", self.student))
        second = self.ok(self.api("GET", f"{STUDENT_INBOX}?limit=4&offset=4", self.student))
        self.assertEqual(len(first) + len(second), 6)
        self.assertFalse({item["id"] for item in first} & {item["id"] for item in second})
        stamps = [item["created_at"] for item in first + second]
        self.assertEqual(stamps, sorted(stamps, reverse=True))

    def test_created_after_filter_limits_admin_and_student_history(self) -> None:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.sql(
            "UPDATE student_notifications SET created_at = now() - interval '31 days' "
            "WHERE recipient_id = :recipient",
            recipient=self.student_id,
        )
        self.student_note(self.student_id, "MENTORSHIP_CONFIRMED", "mentorship_booking", {}, 0)
        student_rows = self.ok(self.api("GET", f"{STUDENT_INBOX}?created_after={cutoff}", self.student))
        self.assertEqual(len(student_rows), 1)

        self.ok(self.api("POST", "/api/admin/signup", json={"name": "History Applicant", "email": "history@example.com"}), 201)
        self.sql(
            "UPDATE admin_notifications SET created_at = now() - interval '31 days' "
            "WHERE recipient_id = :recipient",
            recipient=self.admin_id,
        )
        self.ok(self.api("POST", "/api/admin/signup", json={"name": "Recent Applicant", "email": "recent@example.com"}), 201)
        admin_rows = self.ok(self.api("GET", f"{ADMIN_INBOX}?created_after={cutoff}", self.admin))
        self.assertEqual([item["title"] for item in admin_rows], ["New admin access request"])

    def test_filters_only_ever_return_the_callers_own_notifications(self) -> None:
        self.assertEqual(self.events(self.other, category="payment"), ["PAYMENT_FAILED"])
        self.assertEqual(self.events(self.other, q="interview"), [])
        mine = {item["student_id"] for item in self.ok(self.api("GET", f"{STUDENT_INBOX}?payment_status=failed", self.student))}
        self.assertEqual(mine, {self.student_id})
        # The student inbox is for students, the admin inbox for administrators.
        self.assertEqual(self.api("GET", f"{ADMIN_INBOX}?category=payment", self.student).status_code, 403)
        self.assertEqual(self.api("GET", f"{STUDENT_INBOX}?category=payment", self.admin).status_code, 403)

    def test_admin_search_includes_the_access_request_applicant(self) -> None:
        self.ok(self.api("POST", "/api/admin/signup", json={"name": "Meera Applicant", "email": "meera@example.com"}), 201)
        self.assertEqual(self.events(self.admin, ADMIN_INBOX, q="meera"), ["ADMIN_ACCESS_REQUEST_CREATED"])
        self.assertEqual(self.events(self.admin, ADMIN_INBOX, category="admin_access_request"), ["ADMIN_ACCESS_REQUEST_CREATED"])
        self.assertEqual(self.events(self.admin, ADMIN_INBOX, category="rental_order"), [])
