"""LOW-07: a plan checkout reuses the student's valid pending order instead of creating duplicates."""

import threading
from unittest.mock import MagicMock, patch
from uuid import uuid4

from tests import test_subscriptions_and_payments as base

CHECKOUT = "/api/subscriptions/checkout"


class CheckoutReuseTests(base.SubscriptionAndPaymentTests):
    """Reuses the payment test setup (plan, admin, student, Razorpay keys and helpers)."""

    def checkout(self, key: str | None = None, plan: dict | None = None, token: str | None = None) -> dict:
        headers = {"Idempotency-Key": key} if key else {}
        return self.ok(self.api("POST", CHECKOUT, token or self.student, json={"plan_id": (plan or self.plan)["id"]}, headers=headers), 201)

    def orders(self) -> int:
        return self.sql("SELECT count(*) FROM orders").scalar_one()

    def selections(self) -> int:
        return len(self.ok(self.api("GET", "/api/admin/notifications?event_type=PLAN_SELECTED", self.admin)))

    def parallel(self, *keys):
        barrier = threading.Barrier(len(keys))
        results = []

        def run(key):
            barrier.wait()
            response = self.api("POST", CHECKOUT, self.student, json={"plan_id": self.plan["id"]},
                                headers={"Idempotency-Key": key} if key else {})
            results.append((response.status_code, response.json().get("id")))

        threads = [threading.Thread(target=run, args=(key,)) for key in keys]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        return results

    def start_payment(self, order: dict, provider_order_id: str, client: MagicMock | None = None) -> dict:
        client = client or MagicMock()
        client.order.create.return_value = {"id": provider_order_id}
        with patch("app.services.payment_service.razorpay.Client", return_value=client):
            return self.ok(self.api("POST", "/api/payments/create-order", self.student, json={"order_id": order["id"]}), 201)

    # ------------------------------------------------------------ scenarios

    def test_double_click_and_two_tabs_get_one_order_and_one_plan_selected(self) -> None:
        key = str(uuid4())
        same_key = self.parallel(key, key)  # double click: one ticket, two requests at once
        tabs = self.parallel(str(uuid4()), str(uuid4()), None)  # two tabs and a client without a ticket
        ids = {order_id for _, order_id in same_key + tabs}
        self.assertEqual({code for code, _ in same_key + tabs}, {201})
        self.assertEqual(len(ids), 1)
        self.assertEqual(self.orders(), 1)
        self.assertEqual(self.selections(), 1)

    def test_retry_after_lost_reply_refresh_and_reuse(self) -> None:
        key = str(uuid4())
        first = self.checkout(key)
        self.assertEqual(self.checkout(key)["id"], first["id"])  # the reply was lost: same ticket again
        self.assertEqual(self.checkout()["id"], first["id"])  # page refreshed: no ticket, order reused
        self.assertEqual(self.checkout(str(uuid4()))["id"], first["id"])  # a new ticket reuses it too
        self.assertEqual((self.orders(), self.selections()), (1, 1))
        self.assertEqual(first["status"], "pending")
        self.assertEqual(first["total_amount"], "499.00")

    def test_an_attempt_in_progress_keeps_its_razorpay_order(self) -> None:
        order = self.checkout()
        client = MagicMock()
        payment = self.start_payment(order, "order_ACTIVE", client)
        again = self.checkout(str(uuid4()))
        self.assertEqual(again["id"], order["id"])
        self.assertEqual(self.start_payment(again, "order_SECOND", client)["provider_order_id"], "order_ACTIVE")
        self.assertEqual(client.order.create.call_count, 1)
        self.assertEqual(self.sql("SELECT count(*) FROM payments").scalar_one(), 1)
        self.assertEqual(payment["provider_order_id"], "order_ACTIVE")

    def test_a_failed_attempt_can_be_tried_again_on_the_same_order(self) -> None:
        order = self.checkout()
        self.start_payment(order, "order_FAIL")
        failed = {"event": "payment.failed", "payload": {"payment": {"entity": {"id": "pay_F", "order_id": "order_FAIL"}}}}
        self.assertEqual(self.ok(self.webhook(failed, event_id="evt_fail"))["status"], "failed")
        retry = self.checkout(str(uuid4()))
        self.assertEqual(retry["id"], order["id"])  # still pending and unpaid
        self.assertEqual(self.ok(self.pay(retry, "order_RETRY"))["payment"]["status"], "paid")
        self.assertEqual(self.subscription_count(), 1)
        self.assertEqual(self.selections(), 1)

    def test_cancelled_or_failed_orders_are_never_reused(self) -> None:
        key = str(uuid4())
        first = self.checkout(key)
        self.ok(self.api("PATCH", f"/api/orders/admin/{first['id']}/status", self.admin, json={"status": "cancelled"}))
        second = self.checkout()
        self.assertNotEqual(second["id"], first["id"])
        # The old ticket's order has ended unpaid: retrying it starts a new checkout, then keeps returning it.
        retried = self.checkout(key)
        self.assertEqual(retried["id"], second["id"])
        self.assertEqual(self.checkout(key)["id"], second["id"])
        self.ok(self.api("PATCH", f"/api/orders/admin/{second['id']}/status", self.admin, json={"status": "failed"}))
        third = self.checkout()
        self.assertNotIn(third["id"], {first["id"], second["id"]})
        self.assertEqual(third["status"], "pending")
        self.assertEqual(self.selections(), 3)

    def test_success_events_follow_verified_payment_and_the_next_checkout_is_new(self) -> None:
        order = self.checkout()
        events = "/api/admin/notifications?event_type="
        self.assertEqual(self.ok(self.api("GET", events + "PAYMENT_SUCCESS", self.admin)), [])
        self.assertEqual(self.ok(self.api("GET", events + "SUBSCRIPTION_CREATED", self.admin)), [])
        self.ok(self.pay(order, "order_OK"))
        captured = {"event": "payment.captured", "payload": {"payment": {"entity": {
            "id": "pay_order_OK", "order_id": "order_OK", "amount": 49900, "currency": "INR", "status": "captured",
        }}}}
        self.assertEqual(self.ok(self.webhook(captured, event_id="evt_ok"))["status"], "already_paid")
        self.assertEqual(self.ok(self.webhook(captured, event_id="evt_ok"))["status"], "duplicate")
        self.assertEqual(len(self.ok(self.api("GET", events + "PAYMENT_SUCCESS", self.admin))), 1)
        self.assertEqual(len(self.ok(self.api("GET", events + "SUBSCRIPTION_CREATED", self.admin))), 1)
        self.assertEqual(self.subscription_count(), 1)
        # The paid order is never handed out again; with the plan active, a renewal is a new order (existing rule).
        renewal = self.checkout()
        self.assertNotEqual(renewal["id"], order["id"])
        self.assertEqual(self.selections(), 2)

    def test_a_new_price_or_another_plan_gets_its_own_order(self) -> None:
        first = self.checkout()
        other = self.ok(self.api("POST", "/api/admin/plans", self.admin, json={
            "code": "max", "name": "Max", "price": "999.00", "duration_days": 90, "trial_days": 0,
        }), 201)
        self.assertNotEqual(self.checkout(plan=other)["id"], first["id"])
        self.ok(self.api("PATCH", f"/api/admin/plans/{self.plan['id']}", self.admin, json={"price": "599.00"}))
        repriced = self.checkout()
        self.assertNotEqual(repriced["id"], first["id"])
        self.assertEqual(repriced["total_amount"], "599.00")
        self.assertEqual(self.checkout()["id"], repriced["id"])

    def test_admin_order_shows_the_live_payment_status(self) -> None:
        """LOW-06: the PLAN_SELECTED notice opens an order that reports its payment status now."""
        order = self.checkout()
        path = f"/api/orders/admin/{order['id']}"
        self.assertIsNone(self.ok(self.api("GET", path, self.admin))["payment_status"])
        self.start_payment(order, "order_LIVE")
        self.assertEqual(self.ok(self.api("GET", path, self.admin))["payment_status"], "pending")
        failed = {"event": "payment.failed", "payload": {"payment": {"entity": {"id": "pay_L", "order_id": "order_LIVE"}}}}
        self.ok(self.webhook(failed, event_id="evt_live"))
        self.assertEqual(self.ok(self.api("GET", path, self.admin))["payment_status"], "failed")
        self.ok(self.pay(order, "order_LIVE2"))
        live = self.ok(self.api("GET", path, self.admin))
        self.assertEqual((live["status"], live["payment_status"]), ("confirmed", "paid"))
        self.assertEqual(self.api("GET", path, self.student).status_code, 403)

    def test_orders_are_never_shared_between_students(self) -> None:
        other = self.register("other-student@example.com", "9000000003")
        mine = self.checkout()
        theirs = self.checkout(token=other)
        self.assertNotEqual(mine["id"], theirs["id"])


# The parent class's tests already run from their own module.
for _name in [name for name in vars(base.SubscriptionAndPaymentTests) if name.startswith("test_")]:
    setattr(CheckoutReuseTests, _name, None)
del _name
