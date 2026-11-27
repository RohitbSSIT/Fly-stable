import hashlib
import hmac
import json
from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import func, select

from app.core.config import settings
from app.core.timezone import today_ist
from app.models.payment import Payment
from app.models.rental_order import RentalOrder
from tests.test_rentals import ORDERS_URL, order_payload


def test_quote_and_confirm_offline_with_idempotency(client, db_session, factory, student_headers, admin_headers):
    product = factory.rental_product(price_per_day=Decimal("21.50"), security_deposit=Decimal("0"), max_duration_days=3)
    deposited_product = factory.rental_product(price_per_day=Decimal("20"), security_deposit=Decimal("50"))
    one_day = order_payload((product, 2), days=1)
    assert Decimal(client.post("/api/rentals/quote", json=one_day, headers=student_headers).json()["total_amount"]) == 43
    payload = order_payload((product, 2), (deposited_product, 1), days=3)
    payload.pop("end_date")
    payload["duration_days"] = 3
    assert client.post("/api/rentals/quote", json=payload | {"duration_days": 4}, headers=student_headers).status_code == 400
    quote = client.post("/api/rentals/quote", json=payload, headers=student_headers)
    assert quote.status_code == 200, quote.text
    assert quote.json()["rental_amount"] == "189.00"
    assert quote.json()["security_deposit"] == "50.00"
    assert quote.json()["total_amount"] == "239.00"

    reviewed = payload | {"total_amount": "1.00", "quote_revision": quote.json()["quote_revision"]}
    response = client.post(ORDERS_URL, json=reviewed, headers=student_headers)
    assert response.status_code == 201, response.text
    order = response.json()
    assert (order["status"], order["payment_status"], order["duration_days"]) == ("confirmed", "unpaid", 3)
    assert (order["total_amount"], order["security_deposit"]) == ("239.00", "50.00")
    assert sorted(Decimal(item["security_deposit"]) for item in order["items"]) == [0, 50]
    assert db_session.scalar(select(func.count()).select_from(Payment)) == 0
    # Retries can use either supported duration representation and still resolve to the same booking.
    end = order["end_date"]
    dates = {**payload, "end_date": end, "items": list(reversed(payload["items"]))}
    dates.pop("duration_days")
    assert client.post(ORDERS_URL, json=dates, headers=student_headers).json()["id"] == order["id"]
    assert client.post("/api/payments/create-order", json={"rental_order_id": order["id"]},
                       headers=student_headers).status_code == 409

    assert client.patch(f"/api/rentals/products/{product.id}", headers=admin_headers,
                        json={"price_per_day": "99"}).status_code == 200
    assert client.post(ORDERS_URL, json=reviewed, headers=student_headers | {
        "Idempotency-Key": str(uuid4()),
    }).status_code == 409
    original = client.get(f"{ORDERS_URL}/{order['id']}", headers=student_headers).json()
    assert original["total_amount"] == "239.00"
    assert [item["price_per_day"] for item in original["items"] if item["product_id"] == str(product.id)] == ["21.50"]
    notices = client.get("/api/student/notifications?event_type=RENTAL_CONFIRMED", headers=student_headers).json()
    assert [notice["message"] for notice in notices] == ["Your rental order has been confirmed successfully!"]
    assert notices[0]["metadata"]["payment_status"] == "unpaid"
    directory = client.get("/api/admin/students?rental_status=confirmed&limit=1", headers=admin_headers)
    assert directory.status_code == 200, directory.text
    assert directory.headers["X-Total-Count"] == "1"
    assert directory.json()[0]["latest_rental_status"] == "confirmed"


def test_existing_rental_checkout_webhook_still_records_real_capture(
    client, db_session, monkeypatch, student_user, student_headers, admin_headers,
):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "test-rental-webhook")
    start = today_ist() + timedelta(days=1)
    order = RentalOrder(
        student_id=student_user.id, order_number=f"RENT-{uuid4().hex}", start_date=start, end_date=start,
        rental_amount=Decimal("50"), security_deposit=Decimal("0"), total_amount=Decimal("50"),
    )
    db_session.add(order)
    db_session.flush()
    payment = Payment(
        rental_order_id=order.id, user_id=student_user.id, amount=order.total_amount, provider_order_id="order_legacy_rental",
    )
    db_session.add(payment)
    db_session.commit()

    payload = {"event": "payment.captured", "payload": {"payment": {"entity": {
        "id": "pay_legacy_rental", "order_id": "order_legacy_rental", "status": "captured",
        "amount": 5000, "currency": "INR",
    }}}}
    body = json.dumps(payload).encode()
    signature = hmac.new(b"test-rental-webhook", body, hashlib.sha256).hexdigest()
    headers = {"X-Razorpay-Signature": signature, "X-Razorpay-Event-Id": "evt_legacy_capture"}
    assert client.post("/api/payments/webhook", content=body, headers=headers).json() == {"status": "paid"}
    assert client.post("/api/payments/webhook", content=body, headers=headers).json() == {"status": "duplicate"}
    result = client.get(f"{ORDERS_URL}/{order.id}", headers=student_headers).json()
    assert (result["status"], result["payment_status"]) == ("confirmed", "paid")
    notice = client.get("/api/student/notifications?event_type=RENTAL_CONFIRMED", headers=student_headers).json()
    assert len(notice) == 1
    overview = client.get("/api/admin/overview", headers=admin_headers)
    assert overview.status_code == 200, overview.text
    assert Decimal(overview.json()["revenue_summary"]["total_collected"]) == 50
