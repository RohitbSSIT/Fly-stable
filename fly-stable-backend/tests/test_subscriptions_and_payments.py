import hashlib
import hmac
import json
from unittest.mock import MagicMock, patch
from uuid import uuid4

from razorpay.errors import BadRequestError
from sqlalchemy.exc import OperationalError

from app.core.config import settings
from tests.postgres_support import PostgresTestCase, requires_postgres

WEBHOOK_SECRET = "test-webhook-secret"


@requires_postgres
class SubscriptionAndPaymentTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        keys = patch.multiple(
            settings,
            RAZORPAY_KEY_ID="rzp_test_key",
            RAZORPAY_KEY_SECRET="rzp_test_secret",
            RAZORPAY_WEBHOOK_SECRET=WEBHOOK_SECRET,
        )
        keys.start()
        self.addCleanup(keys.stop)

        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        subject = self.ok(
            self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Physics", "code": "PHY"}),
            201,
        )
        book = self.ok(
            self.api(
                "POST",
                f"/api/admin/subjects/{subject['id']}/books",
                self.admin,
                json={"name": "Book 1", "is_free": True},
            ),
            201,
        )
        self.module = self.ok(
            self.api(
                "POST",
                f"/api/admin/books/{book['id']}/modules",
                self.admin,
                json={"title": "Paid module", "is_published": True, "is_free": False},
            ),
            201,
        )
        mid = self.module["id"]
        self.ok(
            self.api(
                "POST",
                f"/api/admin/modules/{mid}/content-blocks",
                self.admin,
                json={"content_type": "text", "content_text": "Lesson", "is_published": True},
            ),
            201,
        )
        for title, is_free in (("Free sample", True), ("Paid notes", False)):
            self.ok(
                self.api(
                    "POST",
                    f"/api/admin/modules/{mid}/study-materials",
                    self.admin,
                    json={"title": title, "content_type": "pdf", "is_free": is_free, "is_published": True},
                ),
                201,
            )
        self.plan = self.ok(
            self.api(
                "POST",
                "/api/admin/plans",
                self.admin,
                json={"code": "pro", "name": "Pro", "price": "499.00", "duration_days": 30, "trial_days": 7},
            ),
            201,
        )

    # ------------------------------------------------------------ helpers

    def content_status(self, token: str | None) -> int:
        return self.api("GET", f"/api/modules/{self.module['id']}/content-blocks", token).status_code

    def material_titles(self, token: str | None) -> list[str]:
        response = self.api("GET", f"/api/modules/{self.module['id']}/study-materials", token)
        return sorted(item["title"] for item in self.ok(response))

    def pay(self, order: dict, provider_order_id: str) -> dict:
        client = MagicMock()
        client.order.create.return_value = {"id": provider_order_id}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            checkout = self.ok(
                self.api("POST", "/api/payments/create-order", self.student, json={"order_id": order["id"]}),
                201,
            )
        self.assertEqual(checkout["amount"], 49900)
        client.payment.fetch.return_value = {
            "order_id": provider_order_id,
            "amount": 49900,
            "currency": "INR",
            "status": "captured",
        }
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            return self.api(
                "POST",
                "/api/payments/verify",
                self.student,
                json={
                    "payment_id": checkout["payment_id"],
                    "razorpay_order_id": provider_order_id,
                    "razorpay_payment_id": f"pay_{provider_order_id}",
                    "razorpay_signature": "checked-by-mock",
                },
            )

    def webhook(self, body: dict, *, event_id: str, secret: str = WEBHOOK_SECRET):
        raw = json.dumps(body).encode()
        signature = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        return self.api(
            "POST",
            "/api/payments/webhook",
            content=raw,
            headers={"X-Razorpay-Signature": signature, "X-Razorpay-Event-Id": event_id},
        )

    def subscription_count(self) -> int:
        return self.sql("SELECT count(*) FROM subscriptions").scalar_one()

    # ------------------------------------------------------------ tests

    def test_paid_module_content_needs_access(self) -> None:
        self.assertEqual(self.content_status(None), 401)
        self.assertEqual(self.content_status(self.student), 403)
        self.assertEqual(self.content_status(self.admin), 200)
        self.assertEqual(self.material_titles(None), ["Free sample"])
        self.assertEqual(self.material_titles(self.student), ["Free sample"])

    def test_admin_granted_entitlement_opens_the_module(self) -> None:
        student_id = self.ok(self.api("GET", "/api/auth/me", self.student))["id"]
        self.ok(
            self.api(
                "POST",
                "/api/entitlements/admin",
                self.admin,
                json={"user_id": student_id, "item_type": "module", "item_id": self.module["id"], "source": "admin"},
            ),
            201,
        )
        self.assertEqual(self.content_status(self.student), 200)
        self.assertEqual(self.material_titles(self.student), ["Free sample", "Paid notes"])

    def test_free_trial_opens_content_once(self) -> None:
        self.ok(self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": self.plan["id"]}), 201)
        self.assertEqual(self.content_status(self.student), 200)
        again = self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": self.plan["id"]})
        self.assertEqual(again.status_code, 409)

    def test_subscriptions_keep_their_plan_name_after_the_plan_is_retired(self) -> None:
        started = self.ok(self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": self.plan["id"]}), 201)
        self.assertEqual(started["plan_name"], "Pro")
        self.ok(self.api("PATCH", f"/api/admin/plans/{self.plan['id']}", self.admin, json={"is_active": False}))
        mine = self.ok(self.api("GET", "/api/subscriptions/mine", self.student))
        self.assertEqual([(item["id"], item["plan_name"]) for item in mine], [(started["id"], "Pro")])
        listed = self.ok(self.api("GET", "/api/admin/subscriptions", self.admin))
        self.assertEqual(listed[0]["plan_name"], "Pro")

    def test_an_admin_opens_one_subscription_directly(self) -> None:
        started = self.ok(self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": self.plan["id"]}), 201)
        path = f"/api/admin/subscriptions/{started['id']}"
        record = self.ok(self.api("GET", path, self.admin))
        self.assertEqual((record["id"], record["plan_name"], record["user_id"]), (started["id"], "Pro", started["user_id"]))
        self.assertEqual(self.api("GET", f"/api/admin/subscriptions/{uuid4()}", self.admin).status_code, 404)
        self.assertEqual(self.api("GET", path, self.student).status_code, 403)  # admin route

    def test_expired_subscription_loses_access(self) -> None:
        self.ok(self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": self.plan["id"]}), 201)
        self.sql("UPDATE subscriptions SET starts_at = now() - interval '9 days', ends_at = now() - interval '1 day'")
        self.assertEqual(self.content_status(self.student), 403)

    def test_checkout_uses_server_price_and_payment_activates_once(self) -> None:
        headers = {"Idempotency-Key": str(uuid4())}
        checkout = "/api/subscriptions/checkout"
        payload = {"plan_id": self.plan["id"], "price": "1"}
        order = self.ok(
            self.api("POST", checkout, self.student, json=payload, headers=headers),
            201,
        )
        replay = self.ok(self.api("POST", checkout, self.student, json=payload, headers=headers), 201)
        self.assertEqual(replay["id"], order["id"])
        self.assertEqual(order["total_amount"], "499.00")
        self.assertEqual(self.content_status(self.student), 403)
        selected, = self.ok(self.api("GET", "/api/admin/notifications?event_type=PLAN_SELECTED", self.admin))
        self.assertEqual(selected["entity_id"], order["id"])
        self.assertEqual(selected["metadata"]["payment_status"], "pending")
        self.assertEqual(selected["metadata"]["subscription_status"], "not_created")
        self.assertEqual(self.ok(self.api("GET", "/api/student/notifications", self.student)), [])
        inbox = "/api/admin/notifications?event_type=SUBSCRIPTION_CREATED"
        self.assertEqual(self.ok(self.api("GET", inbox, self.admin)), [])

        payment = self.ok(self.pay(order, "order_A"))["payment"]
        self.assertEqual(self.content_status(self.student), 200)
        self.assertEqual(self.subscription_count(), 1)
        subscription = self.ok(self.api("GET", "/api/subscriptions/mine", self.student))[0]
        activated, = self.ok(self.api("GET", "/api/student/notifications", self.student))
        self.assertEqual(activated["event_type"], "SUBSCRIPTION_ACTIVATED")
        self.assertEqual(activated["entity_id"], subscription["id"])
        paid, = self.ok(self.api("GET", "/api/admin/notifications?event_type=PAYMENT_SUCCESS", self.admin))
        self.assertEqual(paid["entity_id"], payment["id"])
        notice, = self.ok(self.api("GET", inbox, self.admin))
        self.assertEqual(notice["entity_id"], subscription["id"])
        self.assertEqual(notice["metadata"]["payment_id"], payment["id"])
        self.assertEqual(notice["metadata"]["subscription_status"], "active")
        self.assertEqual(notice["metadata"]["payment_status"], "paid")
        self.assertFalse(notice["is_read"])
        detail_url = f"/api/admin/notifications/{notice['id']}"
        self.assertEqual(self.ok(self.api("GET", detail_url, self.admin)), notice)
        self.assertEqual(self.api("GET", detail_url, self.student).status_code, 403)
        read = self.ok(self.api("PATCH", detail_url + "/read", self.admin))
        self.assertTrue(read["is_read"])
        self.assertEqual(self.ok(self.api("PATCH", detail_url + "/read", self.admin))["read_at"], read["read_at"])
        self.assertEqual(self.ok(self.api("GET", inbox + "&is_read=false", self.admin)), [])

        # Renewing stacks the next period after the current one.
        renewal = self.ok(self.api("POST", "/api/subscriptions/checkout", self.student, json={"plan_id": self.plan["id"]}), 201)
        self.ok(self.pay(renewal, "order_B"))
        periods = self.sql("SELECT starts_at, ends_at FROM subscriptions ORDER BY starts_at").all()
        self.assertEqual(periods[1].starts_at, periods[0].ends_at)

    def test_webhook_signature_replay_and_failure_handling(self) -> None:
        order = self.ok(self.api("POST", "/api/subscriptions/checkout", self.student, json={"plan_id": self.plan["id"]}), 201)
        client = MagicMock()
        client.order.create.return_value = {"id": "order_W"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            self.ok(self.api("POST", "/api/payments/create-order", self.student, json={"order_id": order["id"]}), 201)

        captured = {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {
                "id": "pay_W", "order_id": "order_W", "amount": 49900, "currency": "INR", "status": "captured",
            }}},
        }
        self.assertEqual(self.webhook(captured, event_id="evt_1", secret="wrong").status_code, 400)
        self.assertEqual(self.subscription_count(), 0)

        tampered = json.loads(json.dumps(captured))
        tampered["payload"]["payment"]["entity"]["amount"] = 100
        self.assertEqual(self.ok(self.webhook(tampered, event_id="evt_0"))["status"], "amount_mismatch")
        self.assertEqual(self.subscription_count(), 0)

        with patch(
            "app.services.notification_service.publish_admin_event",
            side_effect=OperationalError(None, None, RuntimeError("inbox write failed")),
        ):
            self.assertEqual(self.webhook(captured, event_id="evt_1").status_code, 500)
        self.assertEqual(self.subscription_count(), 0)
        self.assertEqual(self.sql(
            "SELECT count(*) FROM payment_events WHERE provider_event_id = 'evt_1'"
        ).scalar_one(), 0)

        self.assertEqual(self.ok(self.webhook(captured, event_id="evt_1"))["status"], "paid")
        self.assertEqual(self.ok(self.webhook(captured, event_id="evt_1"))["status"], "duplicate")
        self.assertEqual(self.ok(self.webhook(captured, event_id="evt_2"))["status"], "already_paid")
        self.assertEqual(self.subscription_count(), 1)
        self.assertEqual(self.content_status(self.student), 200)
        notices = self.ok(self.api("GET", "/api/admin/notifications?event_type=SUBSCRIPTION_CREATED", self.admin))
        self.assertEqual(len(notices), 1)
        self.assertEqual(len(self.ok(self.api("GET", "/api/admin/notifications?event_type=PAYMENT_SUCCESS", self.admin))), 1)
        self.assertEqual(len(self.ok(self.api(
            "GET", "/api/student/notifications?event_type=SUBSCRIPTION_ACTIVATED", self.student,
        ))), 1)

        # A failed payment marks only a pending payment as failed.
        second = self.ok(self.api("POST", "/api/subscriptions/checkout", self.student, json={"plan_id": self.plan["id"]}), 201)
        client.order.create.return_value = {"id": "order_F"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            self.ok(self.api("POST", "/api/payments/create-order", self.student, json={"order_id": second["id"]}), 201)
        failed = {"event": "payment.failed", "payload": {"payment": {"entity": {"id": "pay_F", "order_id": "order_F"}}}}
        self.assertEqual(self.ok(self.webhook(failed, event_id="evt_3"))["status"], "failed")
        status_value = self.sql("SELECT status FROM payments WHERE provider_order_id = 'order_F'").scalar_one()
        self.assertEqual(status_value, "failed")

    def test_a_retry_after_a_failed_attempt_is_verified(self) -> None:
        # Razorpay lets the student retry inside the same order after a failed attempt; the
        # payment.failed webhook for the first attempt must not block the successful retry.
        order = self.ok(self.api("POST", "/api/subscriptions/checkout", self.student, json={"plan_id": self.plan["id"]}), 201)
        client = MagicMock()
        client.order.create.return_value = {"id": "order_R"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            checkout = self.ok(self.api("POST", "/api/payments/create-order", self.student, json={"order_id": order["id"]}), 201)
            # A second click reuses the same Razorpay order and payment.
            again = self.ok(self.api("POST", "/api/payments/create-order", self.student, json={"order_id": order["id"]}), 201)
        self.assertEqual(again["payment_id"], checkout["payment_id"])
        self.assertEqual(client.order.create.call_count, 1)

        failed = {"event": "payment.failed", "payload": {"payment": {"entity": {"id": "pay_R1", "order_id": "order_R"}}}}
        self.assertEqual(self.ok(self.webhook(failed, event_id="evt_r1"))["status"], "failed")

        client.payment.fetch.return_value = {"order_id": "order_R", "amount": 49900, "currency": "INR", "status": "captured"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            verified = self.api(
                "POST",
                "/api/payments/verify",
                self.student,
                json={
                    "payment_id": checkout["payment_id"],
                    "razorpay_order_id": "order_R",
                    "razorpay_payment_id": "pay_R2",
                    "razorpay_signature": "checked-by-mock",
                },
            )
        self.assertEqual(verified.status_code, 200, verified.text)
        self.assertEqual(self.subscription_count(), 1)
        self.assertEqual(self.content_status(self.student), 200)

    def test_admin_refund_cancels_the_subscription(self) -> None:
        order = self.ok(self.api("POST", "/api/subscriptions/checkout", self.student, json={"plan_id": self.plan["id"]}), 201)
        payment = self.ok(self.pay(order, "order_R"))["payment"]
        self.assertEqual(self.content_status(self.student), 200)
        refund_path = f"/api/payments/admin/{payment['id']}/refund"

        self.assertEqual(self.api("POST", refund_path, self.student, json={"reason": "Changed my mind"}).status_code, 403)
        self.assertEqual(self.api("POST", refund_path, self.admin, json={"reason": ""}).status_code, 422)

        client = MagicMock()
        client.payment.refund.side_effect = BadRequestError("The refund amount is invalid.")
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            failed = self.api("POST", refund_path, self.admin, json={"reason": "Duplicate purchase"})
        self.assertEqual(failed.status_code, 502)
        self.assertEqual(self.content_status(self.student), 200)  # nothing changed
        self.assertEqual(len(self.emails), 1)  # only the receipt; a failed refund emails nobody

        client = MagicMock()
        client.payment.refund.return_value = {"id": "rfnd_1", "status": "processed"}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            refunded = self.ok(self.api("POST", refund_path, self.admin, json={"reason": "Duplicate purchase"}))
        client.payment.refund.assert_called_once()
        provider_payment_id, data = client.payment.refund.call_args.args
        self.assertEqual((provider_payment_id, data["amount"]), ("pay_order_R", 49900))
        self.assertEqual((refunded["status"], refunded["refund_id"], refunded["refund_reason"]), ("refunded", "rfnd_1", "Duplicate purchase"))
        self.assertEqual(self.content_status(self.student), 403)
        self.assertEqual(self.sql("SELECT status FROM orders WHERE id = :id", id=order["id"]).scalar_one(), "cancelled")
        self.assertEqual(self.emails[-1].to, "student@example.com")
        self.assertIn("rfnd_1", self.emails[-1].body)

        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            again = self.api("POST", refund_path, self.admin, json={"reason": "Duplicate purchase"})
        self.assertEqual(again.status_code, 409)
        client.payment.refund.assert_called_once()

    def test_students_cannot_manage_plans(self) -> None:
        response = self.api("POST", "/api/admin/plans", self.student, json={
            "code": "x", "name": "Hack", "price": "1.00", "duration_days": 1,
        })
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.ok(self.api("GET", "/api/plans"))[0]["code"], "PRO")
