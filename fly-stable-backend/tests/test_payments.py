"""Payments (Razorpay is postponed).

These tests never call Razorpay. Razorpay keys are blank during tests, so
the endpoints must refuse safely and must never mark anything as paid.
"""

import uuid

import pytest

from app.core.config import settings

CREATE_URL = "/api/payments/create-order"
VERIFY_URL = "/api/payments/verify"


@pytest.fixture
def without_razorpay_keys(monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", None)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", None)


def verify_body(payment, **overrides):
    return {
        "payment_id": str(payment.id),
        "razorpay_order_id": payment.provider_order_id,
        "razorpay_payment_id": "pay_test_123",
        "razorpay_signature": "fake-signature",
    } | overrides


def test_create_payment_without_razorpay_keys_returns_503(
    client, factory, student_user, student_headers, without_razorpay_keys,
):
    order = factory.order(student_user)
    response = client.post(CREATE_URL, json={"order_id": str(order.id)},
                           headers=student_headers)
    assert response.status_code == 503


def test_create_payment_checks_order_owner_status_and_amount(
    client, factory, student_user, other_student, student_headers
):
    theirs = factory.order(other_student)
    paid = factory.order(student_user, status="confirmed")
    zero = factory.order(student_user, amount="0.00")

    def create(order):
        return client.post(CREATE_URL, json={"order_id": str(order.id)},
                           headers=student_headers).status_code

    assert create(theirs) == 404
    assert create(paid) == 409
    assert create(zero) == 400


def test_existing_pending_payment_is_reused_without_calling_razorpay(
    client, factory, student_user, student_headers, monkeypatch
):
    # Test keys only; razorpay.Client is blocked by the client fixture,
    # so this passes only if no new Razorpay order is created.
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_dummy")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "dummy-secret")
    order = factory.order(student_user, amount="250.00")
    payment = factory.payment(order)

    response = client.post(CREATE_URL, json={"order_id": str(order.id)},
                           headers=student_headers)

    assert response.status_code == 201
    body = response.json()
    assert body["payment_id"] == str(payment.id)
    assert body["amount"] == 25000  # paise


def test_verify_without_razorpay_keys_does_not_mark_paid(
    client, db_session, factory, student_user, student_headers, without_razorpay_keys,
):
    order = factory.order(student_user)
    payment = factory.payment(order)

    response = client.post(VERIFY_URL, json=verify_body(payment), headers=student_headers)

    assert response.status_code == 503
    db_session.refresh(payment)
    db_session.refresh(order)
    assert payment.status == "pending"
    assert payment.paid_at is None
    assert order.status == "pending"


def test_verify_rejects_wrong_owner_or_wrong_order_id(
    client, factory, student_user, other_student, student_headers
):
    mine = factory.payment(factory.order(student_user))
    theirs = factory.payment(factory.order(other_student))

    wrong_owner = client.post(VERIFY_URL, json=verify_body(theirs), headers=student_headers)
    wrong_order = client.post(VERIFY_URL,
                              json=verify_body(mine, razorpay_order_id="order_other"),
                              headers=student_headers)
    unknown = client.post(VERIFY_URL, json=verify_body(mine, payment_id=str(uuid.uuid4())),
                          headers=student_headers)

    assert wrong_owner.status_code == 404
    assert wrong_order.status_code == 400
    assert unknown.status_code == 404


def test_failed_payment_needs_razorpay_confirmation(client, factory, student_user, student_headers, monkeypatch):
    # A failed attempt may be retried in the same Razorpay order, but the retry only counts once
    # Razorpay confirms it: a bad signature is refused and the payment stays failed.
    from razorpay.errors import SignatureVerificationError

    from app.services import payment_service

    class Client:
        class utility:
            @staticmethod
            def verify_payment_signature(_data):
                raise SignatureVerificationError("bad signature")

    monkeypatch.setattr(payment_service, "get_razorpay_client", lambda: Client)
    payment = factory.payment(factory.order(student_user), status="failed")
    response = client.post(VERIFY_URL, json=verify_body(payment), headers=student_headers)
    assert response.status_code == 400
    factory.db.refresh(payment)
    assert payment.status == "failed"


def test_payment_lists_respect_ownership(
    client, factory, student_user, other_student, student_headers, admin_headers
):
    mine = factory.payment(factory.order(student_user))
    theirs = factory.payment(factory.order(other_student))

    my_list = client.get("/api/payments/mine", headers=student_headers).json()
    assert [p["id"] for p in my_list] == [str(mine.id)]
    assert client.get(f"/api/payments/mine/{theirs.id}",
                      headers=student_headers).status_code == 404
    assert client.get("/api/payments/admin", headers=student_headers).status_code == 403
    # Admins see every payment; count only the two made by this test (other tests may leave rows).
    admin_ids = {p["id"] for p in client.get("/api/payments/admin", headers=admin_headers).json()}
    assert {str(mine.id), str(theirs.id)} <= admin_ids


@pytest.mark.skip(reason="Razorpay integration is postponed; needs sandbox keys and mocks.")
def test_verified_razorpay_payment_marks_order_confirmed():
    """Add when Razorpay is implemented: signature, amount, currency, captured status."""
