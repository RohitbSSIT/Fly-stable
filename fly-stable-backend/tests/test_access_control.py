"""Authorization sweep: every route is checked for authentication and role, and every
student-owned record is checked against access by another student (IDOR)."""

import re
import uuid
from datetime import date, timedelta
from unittest.mock import MagicMock, patch

from fastapi import APIRouter
from fastapi.routing import APIRoute

import app.main as main_module
from app.core.config import settings
from tests.postgres_support import PostgresTestCase, requires_postgres

PDF = b"%PDF-1.7\n% access-control test\n"
LEVELS = {
    "get_current_admin_user": "admin",
    "get_current_student_user": "student",
    "get_current_user": "user",
    "get_current_active_user": "user",
    "get_optional_user": "optional",
}
RANK = ("admin", "student", "user", "optional")


def _auth_level(dependant) -> str:
    found: set[str] = set()

    def walk(node):
        for sub in node.dependencies:
            name = getattr(sub.call, "__name__", "")
            if name in LEVELS:
                found.add(LEVELS[name])
            walk(sub)

    walk(dependant)
    return next((level for level in RANK if level in found), "public")


def _routes() -> list[tuple[str, str, str]]:
    """(level, method, concrete path) for every API route, with dummy path parameters."""
    seen, routes = set(), []
    for router in vars(main_module).values():
        if not isinstance(router, APIRouter) or id(router) in seen:
            continue
        seen.add(id(router))
        for route in router.routes:
            if not isinstance(route, APIRoute):
                continue
            path = re.sub(r"\{[^}]+:path\}", "kyc/x.pdf", route.path)
            path = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)
            for method in route.methods - {"HEAD"}:
                routes.append((_auth_level(route.dependant), method, path))
    return routes


@requires_postgres
class RouteAuthorizationTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.routes = _routes()

    def call(self, method: str, path: str, token: str | None = None):
        body = {"json": {}} if method in {"POST", "PUT", "PATCH"} else {}
        return self.api(method, path, token, **body)

    def test_every_protected_route_requires_authentication(self) -> None:
        protected = [(m, p) for level, m, p in self.routes if level in {"admin", "student", "user"}]
        self.assertGreater(len(protected), 100)
        failures = [f"{m} {p} -> {r.status_code}" for m, p in protected if (r := self.call(m, p)).status_code != 401]
        self.assertEqual(failures, [])

    def test_students_cannot_call_admin_routes(self) -> None:
        admin_routes = [(m, p) for level, m, p in self.routes if level == "admin"]
        failures = [f"{m} {p} -> {r.status_code}" for m, p in admin_routes if (r := self.call(m, p, self.student)).status_code != 403]
        self.assertEqual(failures, [])

    def test_admins_cannot_call_student_only_routes(self) -> None:
        student_routes = [(m, p) for level, m, p in self.routes if level == "student"]
        failures = [f"{m} {p} -> {r.status_code}" for m, p in student_routes if (r := self.call(m, p, self.admin)).status_code != 403]
        self.assertEqual(failures, [])

    def test_admin_paths_are_admin_only(self) -> None:
        public = {
            ("POST", f"/api/admin/{endpoint}")
            for endpoint in (
                "login", "refresh", "signup", "signup/resend", "signup/verify", "setup/request", "setup/verify"
            )
        }
        loose = [
            f"{m} {p} ({level})" for level, m, p in self.routes
            if re.search(r"/admin(/|$)", p) and level != "admin" and (m, p) not in public
        ]
        self.assertEqual(loose, [])

    def test_deactivated_students_are_rejected_everywhere(self) -> None:
        refresh = self.api(
            "POST", "/api/auth/login", data={"username": "student@example.com", "password": "Synthetic-Test-Pass-42"}
        ).json()["refresh_token"]
        self.sql("UPDATE users SET status = 'inactive' WHERE email = 'student@example.com'")
        for level, method, path in self.routes:
            if level in {"student", "user"}:
                self.assertEqual(self.call(method, path, self.student).status_code, 403, f"{method} {path}")
        self.assertEqual(self.api("POST", "/api/auth/refresh", json={"refresh_token": refresh}).status_code, 401)
        login = self.api("POST", "/api/auth/login", data={"username": "student@example.com", "password": "Synthetic-Test-Pass-42"})
        self.assertEqual(login.status_code, 401)


@requires_postgres
class CrossStudentAccessTests(PostgresTestCase):
    """Student B must not read or change anything that belongs to student A."""

    def setUp(self) -> None:
        super().setUp()
        self.s3 = MagicMock()
        self.s3.generate_presigned_url.return_value = "https://s3.example/signed"
        for patcher in (
            patch("app.services.storage_service._client", return_value=self.s3),
            patch.multiple(
                settings,
                AWS_S3_BUCKET="kyc-test-bucket",
                RAZORPAY_KEY_ID="rzp_test_key",
                RAZORPAY_KEY_SECRET="rzp_test_secret",
            ),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.alice = self.register("alice@example.com", "9000000002")
        self.bob = self.register("bob@example.com", "9000000003")
        self.alice_id = self.ok(self.api("GET", "/api/auth/me", self.alice))["id"]
        self.records = self._create_alice_records()

    def _create_alice_records(self) -> dict:
        a = self.admin
        subject = self.ok(self.api("POST", "/api/admin/subjects", a, json={"name": "Navigation", "code": "NAV"}), 201)
        book = self.ok(self.api("POST", f"/api/admin/subjects/{subject['id']}/books", a, json={"name": "Oxford"}), 201)
        module = self.ok(
            self.api("POST", f"/api/admin/books/{book['id']}/modules", a, json={"title": "The Earth", "is_published": True, "is_free": True}),
            201,
        )
        question = self.ok(
            self.api("POST", "/api/questions", a, json={"module_id": module["id"], "question_text": "Shape?", "is_free": True}), 201
        )
        option = self.ok(
            self.api(
                "POST",
                "/api/question-options",
                a,
                json={"question_id": question["id"], "option_text": "Oblate", "option_key": "A", "is_correct": True},
            ),
            201,
        )
        exam = self.ok(
            self.api(
                "POST",
                "/api/mock-exams",
                a,
                json={
                    "subject_id": subject["id"],
                    "title": "Nav Mock",
                    "duration_minutes": 30,
                    "total_questions": 1,
                    "passing_percentage": "50",
                    "is_free": True,
                    "is_published": True,
                },
            ),
            201,
        )
        self.ok(self.api("POST", "/api/mock-exam-questions", a, json={"exam_id": exam["id"], "question_id": question["id"]}), 201)
        plan = self.ok(
            self.api("POST", "/api/admin/plans", a, json={"code": "pro", "name": "Pro", "price": "499.00", "duration_days": 30}), 201
        )
        purpose = self.ok(
            self.api(
                "POST",
                "/api/admin/mentorship/purposes",
                a,
                json={"name": "Career Guidance", "description": "Aviation career planning.", "price": "1500"},
            ),
            201,
        )
        product = self.ok(
            self.api(
                "POST",
                "/api/rentals/products",
                a,
                json={"product_code": "CX3", "name": "CX-3", "price_per_day": "100", "quantity": 2, "available_quantity": 2},
            ),
            201,
        )

        # Alice's own records.
        alice = self.alice
        attempt = self.ok(self.api("POST", "/api/student/exam-attempts/", alice, json={"exam_id": exam["id"]}), 201)
        self.ok(
            self.api(
                "PUT",
                f"/api/student/exam-attempts/{attempt['id']}/answers",
                alice,
                json=[{"question_id": question["id"], "selected_option_id": option["id"]}],
            )
        )
        order = self.ok(self.api("POST", "/api/subscriptions/checkout", alice, json={"plan_id": plan["id"]}), 201)
        client = MagicMock()
        client.order.create.return_value = {"id": "order_A"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            payment = self.ok(self.api("POST", "/api/payments/create-order", alice, json={"order_id": order["id"]}), 201)
        entitlement = self.ok(
            self.api(
                "POST",
                "/api/entitlements/admin",
                a,
                json={"user_id": self.alice_id, "item_type": "module", "item_id": module["id"], "source": "admin"},
            ),
            201,
        )
        booking = self.ok(
            self.api(
                "POST",
                "/api/mentorship/bookings",
                alice,
                json={
                    "purpose_id": purpose["id"],
                    "session_date": (date.today() + timedelta(days=2)).isoformat(),
                    "start_time": "10:00:00",
                    "duration_minutes": 60,
                },
            ),
            201,
        )
        kyc = self.ok(
            self.api(
                "POST",
                "/api/rentals/kyc-documents",
                alice,
                data={"document_type": "id_proof"},
                files={"file": ("id.pdf", PDF, "application/pdf")},
            ),
            201,
        )
        rental = self.ok(
            self.api(
                "POST",
                "/api/rentals/orders",
                alice,
                json={
                    "start_date": (date.today() + timedelta(days=1)).isoformat(),
                    "end_date": (date.today() + timedelta(days=2)).isoformat(),
                    "shipping_address": "12 Runway Road, Pune 411001",
                    "items": [{"product_id": product["id"], "quantity": 1}],
                },
            ),
            201,
        )
        return {
            "attempt": attempt["id"],
            "question": question["id"],
            "option": option["id"],
            "order": order["id"],
            "payment": payment["payment_id"],
            "entitlement": entitlement["id"],
            "booking": booking["id"],
            "kyc": kyc["id"],
            "rental": rental["id"],
        }

    def test_another_student_cannot_touch_alices_records(self) -> None:
        r = self.records
        attempt = f"/api/student/exam-attempts/{r['attempt']}"
        answer = [{"question_id": r["question"], "selected_option_id": r["option"]}]
        attempts = [
            ("GET", attempt, None),
            ("GET", f"{attempt}/questions", None),
            ("GET", f"{attempt}/answers", None),
            ("PUT", f"{attempt}/answers", answer),
            ("POST", f"{attempt}/submit", {"answers": {}}),
            ("GET", f"/api/students/{self.alice_id}/profile", None),
            ("PUT", f"/api/students/{self.alice_id}/profile", {"city": "Hacked"}),
            ("GET", f"/api/orders/mine/{r['order']}", None),
            ("POST", "/api/payments/create-order", {"order_id": r["order"]}),
            ("GET", f"/api/payments/mine/{r['payment']}", None),
            (
                "POST",
                "/api/payments/verify",
                {"payment_id": r["payment"], "razorpay_order_id": "order_A", "razorpay_payment_id": "pay_X", "razorpay_signature": "x"},
            ),
            ("GET", f"/api/entitlements/mine/{r['entitlement']}", None),
            ("POST", f"/api/mentorship/bookings/{r['booking']}/cancel", None),
            ("GET", f"/api/rentals/orders/{r['rental']}", None),
            ("GET", f"/api/rentals/orders/{r['rental']}/history", None),
            ("POST", f"/api/rentals/orders/{r['rental']}/cancel", None),
            ("GET", f"/api/rentals/kyc-documents/{r['kyc']}/download", None),
        ]
        for method, path, body in attempts:
            response = self.api(method, path, self.bob, json=body) if body is not None else self.api(method, path, self.bob)
            self.assertIn(response.status_code, (403, 404), f"{method} {path} -> {response.status_code} {response.text}")

        # Bob's own lists never include Alice's records.
        for path in (
            "/api/student/exam-attempts/",
            "/api/orders/mine",
            "/api/payments/mine",
            "/api/entitlements/mine",
            "/api/mentorship/bookings/me",
            "/api/rentals/orders/mine",
            "/api/rentals/kyc-documents/mine",
            "/api/subscriptions/mine",
            "/api/student/practice-answers",
            "/api/student/progress",
        ):
            self.assertEqual(self.ok(self.api("GET", path, self.bob)), [], path)

        # Alice's data is unchanged and still hers.
        self.assertEqual(self.ok(self.api("GET", f"{attempt}", self.alice))["status"], "in_progress")
        self.assertIsNone(self.ok(self.api("GET", f"/api/students/{self.alice_id}/profile", self.alice))["city"])
        self.assertEqual(self.ok(self.api("GET", f"/api/rentals/orders/{r['rental']}", self.alice))["status"], "confirmed")
