import hmac
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select

from app.core.config import settings
from app.models.order_item import OrderItem
from app.models.referral import ReferralReward, ReferralTransaction, StudentReferral
from app.models.student_notification import StudentNotification
from app.models.subscription import Subscription
from app.models.subscription_plan import SubscriptionPlan
from app.services import notification_service, payment_service
from app.services import referral_service as service


@pytest.fixture
def program(monkeypatch):
    monkeypatch.setattr(settings, "REFERRAL_FRONTEND_BASE_URL", "https://student.example.com")
    monkeypatch.setattr(settings, "REFERRAL_REWARD_AMOUNT", Decimal("123.45"))
    monkeypatch.setattr(settings, "REFERRAL_REWARD_CURRENCY", "INR")
    monkeypatch.setattr(settings, "REFERRAL_MIN_SUBSCRIPTION_VALUE", Decimal("100.00"))
    monkeypatch.setattr(notification_service, "send_email", lambda *_: None)


def _attribute(db_session, referrer, referred):
    code = service.get_or_create_code(db_session, referrer.id)
    return service.attribute_registration(db_session, referred, code.referral_code)


def _purchase(db, factory, user, *, status="paid", amount="199.00", plan_code="STANDARD"):
    now = datetime.now(UTC)
    order = factory.order(user, amount=amount, status="confirmed")
    payment = factory.payment(
        order, status=status, paid_at=now if status == "paid" else None,
        provider_payment_id=f"pay_test_{uuid4().hex}" if status == "paid" else None,
    )
    plan = SubscriptionPlan(code=plan_code, name=plan_code, price=order.total_amount, duration_days=30)
    db.add(plan)
    db.flush()
    db.add_all([
        OrderItem(
            order_id=order.id, item_type="subscription_plan", item_id=plan.id,
            quantity=1, unit_price=order.total_amount, total_amount=order.total_amount,
        ),
        Subscription(
            user_id=user.id, order_id=order.id, plan_id=plan.id, is_trial=False,
            status="active", starts_at=now, ends_at=now + timedelta(days=30),
        ),
    ])
    db.flush()
    return order, payment


def test_student_code_validation_and_registration(
    client, db_session, program, student_user, student_headers, other_student_headers,
):
    code = client.get("/api/referrals/code", headers=student_headers).json()
    assert code == client.get("/api/referrals/code", headers=student_headers).json()
    assert code["referral_link"] == f'https://student.example.com/signup?ref={code["referral_code"]}'
    response = client.post("/api/referrals/validate", json={"referral_code": code["referral_code"].lower()})
    assert response.json() == {"valid": True}
    assert not client.post(
        "/api/referrals/validate", headers=student_headers, json={"referral_code": code["referral_code"]},
    ).json()["valid"]
    assert not client.post("/api/referrals/validate", json={"referral_code": "NO-SUCH-CODE"}).json()["valid"]
    signup = client.post("/api/auth/signup", json={
        "name": "Referral Student", "email": "referral-student@example.com", "phone": "9433312277",
        "password": "CandidatePassword1!", "password_confirmation": "CandidatePassword1!",
        "referral_code": code["referral_code"],
    })
    assert signup.status_code == 201, signup.text
    overview = client.get("/api/referrals/overview", headers=student_headers).json()
    assert overview["total_referrals"] == overview["pending_referrals"] == 1
    assert overview["successful_referrals"] == 0
    assert overview["total_rewards_earned"] == {}
    assert len(client.get("/api/referrals/history", headers=student_headers).json()) == 1
    assert client.get("/api/referrals/history", headers=other_student_headers).json() == []
    assert client.get("/api/referrals/overview").status_code == 401
    referral = db_session.scalar(select(StudentReferral))
    assert str(referral.referred_user_id) == signup.json()["id"]
    assert referral.referrer_user_id == student_user.id
    assert referral.referral_status == "registered"
    assert db_session.scalar(select(func.count()).select_from(StudentNotification).where(
        StudentNotification.recipient_id == student_user.id,
        StudentNotification.event_type == "REFERRAL_REGISTERED",
    )) == 1


def test_referral_attribution_rejects_self_and_duplicate(db_session, student_user, other_student, make_user):
    code = service.get_or_create_code(db_session, student_user.id).referral_code
    with pytest.raises(HTTPException, match="own referral"):
        service.attribute_registration(db_session, student_user, code)
    first = service.attribute_registration(db_session, other_student, code)
    assert service.attribute_registration(db_session, other_student, code).id == first.id
    different_code = service.get_or_create_code(db_session, make_user().id).referral_code
    with pytest.raises(HTTPException, match="already attributed"):
        service.attribute_registration(db_session, other_student, different_code)


def test_invalid_invitation_leaves_signup_available(client):
    payload = {
        "name": "Referral Student", "email": "invited-student@example.com", "phone": "9433312288",
        "password": "CandidatePassword1!", "password_confirmation": "CandidatePassword1!",
    }
    assert client.post("/api/auth/signup", json={**payload, "referral_code": "UNKNOWN"}).status_code == 404
    response = client.post("/api/auth/signup", json=payload)
    assert response.status_code == 201, response.text


def test_captured_subscription_updates_student_referral_overview(
    client, db_session, program, factory, student_user, student_headers, other_student, monkeypatch,
):
    secret = "test-referral-webhook"
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", secret)
    _attribute(db_session, student_user, other_student)
    _, payment = _purchase(db_session, factory, other_student, status="pending")
    db_session.commit()

    payload = {"event": "payment.captured", "payload": {"payment": {"entity": {
        "id": "pay_referral_test", "order_id": payment.provider_order_id, "status": "captured",
        "amount": 19900, "currency": "INR",
    }}}}
    body = json.dumps(payload).encode()
    signature = hmac.new(secret.encode(), body, "sha256").hexdigest()
    assert client.post("/api/payments/webhook", content=body, headers={
        "X-Razorpay-Signature": signature,
    }).json() == {"status": "paid"}
    overview = client.get("/api/referrals/overview", headers=student_headers)
    assert overview.json()["successful_referrals"] == 1


def test_admin_approval_reward_ledger_and_refund(
    client, db_session, program, factory, student_user, student_headers, other_student,
    admin_user, admin_headers, monkeypatch,
):
    referral = _attribute(db_session, student_user, other_student)
    order, payment = _purchase(db_session, factory, other_student)
    service.record_subscription_payment(db_session, order, payment)
    service.record_subscription_payment(db_session, order, payment)
    db_session.commit()
    assert referral.referral_status == "eligible"
    path = f"/api/admin/referrals/{referral.id}"
    assert client.get(path, headers=student_headers).status_code == 403
    assert client.get(f"/api/admin/referrals/{uuid4()}", headers=admin_headers).status_code == 404
    assert client.get("/api/admin/referrals?status=eligible", headers=admin_headers).json()[0]["id"] == str(referral.id)
    admin_original_email = admin_user.email
    admin_user.email = student_user.email
    db_session.commit()
    assert client.post(f"{path}/approve", headers=admin_headers).status_code == 403
    admin_user.email = admin_original_email
    db_session.commit()
    for _ in range(2):
        response = client.post(f"{path}/approve", headers=admin_headers)
        assert response.status_code == 200, response.text
        assert response.json()["reward_status"] == "pending_credit"
    assert db_session.scalar(select(func.count()).select_from(ReferralReward)) == 1
    rewards = client.get("/api/referrals/rewards", headers=student_headers).json()
    assert len(rewards) == 1
    assert rewards[0]["transaction_type"] == "pending_credit"
    assert rewards[0]["amount"] == "123.45"
    assert rewards[0]["credited_at"] is None
    counts = dict(db_session.execute(
        select(StudentNotification.event_type, func.count())
        .where(StudentNotification.entity_id == referral.id).group_by(StudentNotification.event_type)
    ).all())
    assert counts == {"REFERRAL_REGISTERED": 1, "REFERRAL_VERIFIED": 1, "REFERRAL_ELIGIBLE": 1, "REFERRAL_APPROVED": 1}
    _, unrelated_payment = _purchase(db_session, factory, other_student, plan_code="RENEWAL")
    unrelated_payment.status = "refunded"
    service.record_subscription_refund(db_session, unrelated_payment)
    assert referral.referral_status == "approved"
    gateway = SimpleNamespace(payment=SimpleNamespace(refund=lambda *_: {"id": "refund_referral_test"}))
    monkeypatch.setattr(payment_service, "get_razorpay_client", lambda: gateway)
    response = client.post(
        f"/api/payments/admin/{payment.id}/refund", headers=admin_headers, json={"reason": "Test refund"},
    )
    assert response.status_code == 200, response.text
    assert client.get(path, headers=admin_headers).json()["reward_status"] == "voided"
    service.record_subscription_refund(db_session, payment)
    db_session.commit()
    assert db_session.scalar(select(func.count()).select_from(ReferralTransaction)) == 2
    assert client.post(f"{path}/approve", headers=admin_headers).status_code == 409
    assert client.post(f"{path}/reject", headers=admin_headers, json={}).status_code == 409


def test_unpaid_ineligible_and_admin_rejection(
    client, db_session, program, factory, student_user, other_student, admin_headers,
):
    referral = _attribute(db_session, student_user, other_student)
    order, payment = _purchase(db_session, factory, other_student, status="failed")
    service.record_subscription_payment(db_session, order, payment)
    db_session.commit()
    assert referral.referral_status == "verified"
    path = f"/api/admin/referrals/{referral.id}"
    assert client.post(f"{path}/approve", headers=admin_headers).status_code == 409
    order, payment = _purchase(db_session, factory, other_student, plan_code="TRIAL-OFFER", amount="99.00")
    service.record_subscription_payment(db_session, order, payment)
    db_session.commit()
    assert referral.referral_status == "verified"
    body = {"reason": "Ineligible subscription"}
    for _ in range(2):
        response = client.post(f"{path}/reject", headers=admin_headers, json=body)
        assert response.status_code == 200, response.text
        assert response.json()["rejection_reason"] == body["reason"]
    assert client.post(f"{path}/approve", headers=admin_headers).status_code == 409
    assert db_session.scalar(select(func.count()).select_from(ReferralReward)) == 0
    assert db_session.scalar(select(func.count()).select_from(StudentNotification).where(
        StudentNotification.event_type == "REFERRAL_REJECTED",
    )) == 1


def test_admin_list_shows_reward_status_and_admin_routes_are_not_duplicated(
    client, db_session, admin_headers, student_user, other_student, program,
):
    # LOW-03: each referral's reward status comes with the list (one query, no per-row lookups).
    referral = _attribute(db_session, student_user, other_student)
    db_session.flush()
    rows = client.get("/api/admin/referrals", headers=admin_headers).json()
    row = next(item for item in rows if item["id"] == str(referral.id))
    assert (row["referral_status"], row["reward_status"]) == ("registered", "not_created")
    # LOW-02: the admin routes live only under /api/admin/referrals.
    assert client.get("/api/referrals/api/admin/referrals", headers=admin_headers).status_code == 404
