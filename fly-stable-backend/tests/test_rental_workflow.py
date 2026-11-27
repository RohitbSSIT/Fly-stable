import tempfile
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import uuid4

from app.core.config import settings
from app.services.auth_service import password_hash
from tests.postgres_support import PASSWORD, PostgresTestCase, requires_postgres

PDF = b"%PDF-1.7\n% test document\n"


@requires_postgres
class RentalWorkflowTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        # S3 is mocked: no AWS credentials are used or needed.
        self.s3 = MagicMock()
        self.s3.generate_presigned_url.return_value = "https://s3.example/signed"
        for patcher in (
            patch("app.services.storage_service._client", return_value=self.s3),
            patch.multiple(settings, AWS_S3_BUCKET="kyc-test-bucket", KYC_MAX_UPLOAD_MB=1),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.product = self.ok(
            self.api(
                "POST",
                "/api/rentals/products",
                self.admin,
                json={
                    "product_code": "HS-1",
                    "name": "Headset",
                    "price_per_day": "100.00",
                    "security_deposit": "500.00",
                    "quantity": 3,
                    "available_quantity": 3,
                },
            ),
            201,
        )

    def order(self, quantity: int = 2, key: str | None = None) -> dict:
        start = date.today() + timedelta(days=1)
        return self.ok(
            self.api(
                "POST",
                "/api/rentals/orders",
                self.student,
                headers={"Idempotency-Key": key} if key else {},
                json={
                    "start_date": start.isoformat(),
                    "shipping_address": "12 Runway Road, Pune 411001",
                    "end_date": (start + timedelta(days=2)).isoformat(),
                    "items": [{"product_id": self.product["id"], "quantity": quantity}],
                },
            ),
            201,
        )

    def available(self) -> int:
        return self.sql(
            "SELECT available_quantity FROM rental_products WHERE id = :id", id=self.product["id"]
        ).scalar_one()

    def set_status(self, order: dict, new_status: str, token: str | None = None):
        return self.api(
            "POST",
            f"/api/admin/rentals/orders/{order['id']}/status",
            token or self.admin,
            json={"status": new_status, "note": f"to {new_status}"},
        )

    def upload(self, content: bytes = PDF, token: str | None = None):
        return self.api(
            "POST",
            "/api/rentals/kyc-documents",
            token or self.student,
            data={"document_type": "id_proof"},
            files={"file": ("aadhaar.pdf", content, "application/pdf")},
        )

    def sub_admin(self) -> str:
        """An approved, active Sub Admin (other-admin@example.com); returns its token."""
        self.sql("""
            WITH identity AS (
                INSERT INTO admin_users (id, name, email, password_hash, admin_role, email_verified,
                                         created_at, updated_at)
                VALUES (gen_random_uuid(), 'Sub Admin', 'other-admin@example.com', :password,
                        'sub_admin', true, now(), now())
                RETURNING id
            ), account AS (
                INSERT INTO admins (id, user_id, is_active) SELECT gen_random_uuid(), id, true FROM identity
                RETURNING id, user_id
            )
            INSERT INTO admin_access_requests (
                id, name, email, status, reviewer_id, reviewed_at, admin_account_id, applicant_user_id
            )
            SELECT gen_random_uuid(), 'Sub Admin', 'other-admin@example.com', 'Approved',
                   super_admins.id, now(), account.id, account.user_id
            FROM account CROSS JOIN super_admins WHERE super_admins.is_active
        """, password=password_hash.hash(PASSWORD))
        return self.login("other-admin@example.com", admin=True)

    # ------------------------------------------------------------ tests

    def test_full_lifecycle_releases_stock_on_return(self) -> None:
        other_admin = self.sub_admin()
        key = str(uuid4())
        order = self.order(key=key)
        self.assertEqual(self.order(key=key)["id"], order["id"])
        self.assertEqual(order["rental_amount"], "600.00")
        self.assertEqual(order["total_amount"], "1600.00")
        self.assertEqual(self.available(), 1)

        self.assertEqual((order["status"], order["payment_status"]), ("confirmed", "unpaid"))
        self.assertEqual(self.set_status(order, "returned").status_code, 409)  # must ship first
        self.ok(self.set_status(order, "shipped", other_admin))
        self.assertEqual(self.set_status(order, "shipped").status_code, 409)
        self.assertEqual(self.available(), 1)
        self.ok(self.set_status(order, "returned"))
        self.assertEqual(self.available(), 3)
        self.assertEqual(self.set_status(order, "returned").status_code, 409)  # final
        # The acting administrator is not told about their own change; the other administrator is (LOW-05).
        self.assertEqual(self.ok(self.api("GET", "/api/admin/notifications?event_type=RENTAL_RETURNED", self.admin)), [])
        returned, = self.ok(self.api("GET", "/api/admin/notifications?event_type=RENTAL_RETURNED", other_admin))
        self.assertEqual(returned["title"], "Rental returned")
        self.assertEqual(returned["entity_id"], order["id"])
        self.assertEqual(returned["metadata"]["rental_status"], "returned")
        notices = self.ok(self.api("GET", "/api/student/notifications", self.student))
        self.assertEqual([n["event_type"] for n in notices], ["RENTAL_RETURNED", "RENTAL_SHIPPED", "RENTAL_CONFIRMED"])
        self.assertTrue(all(n["entity_id"] == order["id"] for n in notices))

        # The student is emailed about each admin decision, not about their own order.
        self.assertEqual(
            [(email.to, email.subject) for email in self.emails],
            [("student@example.com", f"Rental {order['order_number']}: {status}") for status in ("shipped", "returned")],
        )

        history = self.ok(self.api("GET", f"/api/rentals/orders/{order['id']}/history", self.student))
        self.assertEqual(
            [(h["from_status"], h["to_status"]) for h in history],
            [(None, "confirmed"), ("confirmed", "shipped"), ("shipped", "returned")],
        )
        self.assertIsNotNone(history[1]["changed_by_admin_id"])

    def test_removed_actions_leave_the_order_confirmed(self) -> None:
        order = self.order(quantity=1)
        for action in ("approved", "rejected", "cancelled"):
            self.assertEqual(self.set_status(order, action).status_code, 422)
        self.assertEqual(self.api("POST", f"/api/rentals/orders/{order['id']}/cancel", self.student).status_code, 404)
        listed = self.ok(self.api("GET", "/api/admin/rentals/orders?status=all", self.admin))
        self.assertEqual([(item["id"], item["status"]) for item in listed], [(order["id"], "confirmed")])
        self.assertEqual(self.available(), 2)

    def test_cx3_events_and_recipient_specific_reads(self) -> None:
        self.product = self.ok(self.api("POST", "/api/rentals/products", self.admin, json={
            "product_code": "CX3-ASA", "name": "ASA CX-3 Flight Computer",
            "price_per_day": "100.00", "quantity": 2, "available_quantity": 2,
        }), 201)
        other_admin = self.sub_admin()
        inbox = "/api/admin/notifications"
        # The student's verified signup already reached the Super Admin (APPLICATION_SUBMITTED, MED-03):
        # clear it so the counts below are about the rental alone.
        self.ok(self.api("PATCH", inbox + "/read-all", self.admin))
        order = self.order()
        notice, = self.ok(self.api("GET", inbox + "?category=rental_order", self.admin))
        other_notice, = self.ok(self.api("GET", inbox, other_admin))
        self.assertNotEqual(notice["id"], other_notice["id"])
        self.assertEqual(notice["title"], "CX-3 Flight Computer rental confirmed")
        self.assertEqual(notice["metadata"]["payment_status"], "unpaid")
        self.assertEqual(notice["metadata"]["products"][0]["product_id"], self.product["id"])
        self.assertEqual(self.api("GET", inbox, self.student).status_code, 403)
        path = f"{inbox}/{notice['id']}"
        self.assertEqual(self.api("GET", path, other_admin).status_code, 404)
        self.assertEqual(self.api("PATCH", path + "/read", other_admin).status_code, 404)
        self.assertEqual(self.ok(self.api("PATCH", inbox + "/read-all", other_admin)), {"marked_read": 1})
        self.assertEqual(self.ok(self.api("GET", inbox + "/unread-count", self.admin)), {"unread_count": 1})
        self.assertEqual(self.ok(self.api("GET", inbox + "/unread-count", other_admin)), {"unread_count": 0})

        self.assertEqual(self.ok(self.api("GET", inbox + "?event_type=RENTAL_CONFIRMED", self.admin))[0]["id"], notice["id"])
        for new_status in ("shipped", "returned"):
            self.ok(self.set_status(order, new_status))
        # The Super Admin made these changes, so only the other administrator is told (LOW-05).
        mine = self.ok(self.api("GET", inbox + "?category=rental_order", self.admin))
        self.assertEqual([event["event_type"] for event in mine], ["RENTAL_CONFIRMED"])
        events = self.ok(self.api("GET", inbox + "?category=rental_order", other_admin))
        self.assertEqual([event["event_type"] for event in events], [
            "RENTAL_RETURNED", "RENTAL_CONFIRMED",
        ])
        self.assertEqual(self.ok(self.api("GET", inbox + "?category=rental_order&limit=1&offset=1", other_admin)), [events[1]])
        details = self.ok(self.api("GET", f"/api/admin/rentals/orders/{events[0]['entity_id']}", self.admin))
        self.assertEqual(details["status"], "returned")

    def test_orders_are_private_and_admin_only_actions(self) -> None:
        order = self.order()
        other = self.register("other@example.com", "9000000003")
        self.assertEqual(self.api("GET", f"/api/rentals/orders/{order['id']}", other).status_code, 404)
        self.assertEqual(self.api("POST", f"/api/rentals/orders/{order['id']}/cancel", other).status_code, 404)
        self.assertEqual(self.set_status(order, "shipped", token=self.student).status_code, 403)
        listed = self.ok(self.api("GET", "/api/admin/rentals/orders?status=confirmed", self.admin))
        self.assertEqual([o["id"] for o in listed], [order["id"]])

    def test_kyc_upload_is_validated_and_stored_privately(self) -> None:
        self.assertEqual(self.upload(b"MZ\x90\x00 not a document").status_code, 415)
        self.assertEqual(self.upload(b"").status_code, 400)
        self.assertEqual(self.upload(PDF + b"0" * (1024 * 1024)).status_code, 413)
        self.s3.put_object.assert_not_called()

        document = self.ok(self.upload(), 201)
        self.assertEqual((document["content_type"], document["original_filename"]), ("application/pdf", "aadhaar.pdf"))
        call = self.s3.put_object.call_args.kwargs
        self.assertEqual(call["Bucket"], "kyc-test-bucket")
        self.assertEqual(call["ServerSideEncryption"], "AES256")
        self.assertTrue(call["Key"].startswith("kyc/") and call["Key"].endswith(".pdf"))
        self.assertNotIn("ACL", call)

        link = self.ok(self.api("GET", f"/api/rentals/kyc-documents/{document['id']}/download", self.student))
        self.assertEqual(link, {"url": "https://s3.example/signed", "expires_in": settings.S3_PRESIGNED_URL_EXPIRE_SECONDS})
        self.ok(self.api("GET", f"/api/rentals/kyc-documents/{document['id']}/download", self.admin))
        other = self.register("other@example.com", "9000000003")
        self.assertEqual(
            self.api("GET", f"/api/rentals/kyc-documents/{document['id']}/download", other).status_code, 404
        )
        student_id = document["user_id"]
        listed = self.ok(self.api("GET", f"/api/admin/rentals/kyc-documents?user_id={student_id}", self.admin))
        self.assertEqual(len(listed), 1)

    def test_kyc_upload_without_bucket_is_unavailable_in_production(self) -> None:
        with patch.multiple(settings, AWS_S3_BUCKET=None, APP_ENV="production"):
            self.assertEqual(self.upload().status_code, 503)

    def test_development_without_bucket_stores_files_locally(self) -> None:
        with (
            tempfile.TemporaryDirectory() as folder,
            patch("app.services.storage_service.LOCAL_STORAGE_DIR", Path(folder)),
            patch.multiple(settings, AWS_S3_BUCKET=None, APP_ENV="development"),
        ):
            document = self.ok(self.upload(), 201)
            self.s3.put_object.assert_not_called()
            link = self.ok(self.api("GET", f"/api/rentals/kyc-documents/{document['id']}/download", self.student))
            self.assertTrue(link["url"].startswith("/api/storage/kyc/"))

            downloaded = self.api("GET", link["url"])
            self.assertEqual((downloaded.status_code, downloaded.content), (200, PDF))
            self.assertIn("attachment", downloaded.headers["content-disposition"])
            url, signature = link["url"].split("signature=")
            tampered = url + "signature=" + ("0" if signature[0] != "0" else "1") + signature[1:]
            self.assertEqual(self.api("GET", tampered).status_code, 404)
            self.assertEqual(self.api("GET", "/api/storage/../.env?expires=9999999999&name=x&signature=x").status_code, 404)
