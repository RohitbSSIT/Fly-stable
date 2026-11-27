import hashlib
import hmac
import json
import logging
from datetime import datetime
from decimal import Decimal
from uuid import UUID

import razorpay
from razorpay.errors import (
    BadRequestError,
    GatewayError,
    ServerError,
    SignatureVerificationError,
)
from fastapi import HTTPException, status
from requests.exceptions import RequestException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.core.config import settings
from app.models.order import Order
from app.models.payment import Payment
from app.models.payment_event import PaymentEvent
from app.models.rental_order import RentalOrder
from app.models.user import User
from app.schemas.payment import (
    PaymentCheckoutResponse,
    PaymentCreateRequest,
    PaymentVerificationRequest,
)
from app.services import notification_events, notification_service, referral_service, rental_service
from app.services.entitlement_service import grant_order_entitlements, revoke_order_access


logger = logging.getLogger(__name__)


def get_razorpay_credentials() -> tuple[str, str]:
    key_id, key_secret = settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET
    if not key_id or not key_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Razorpay credentials are not configured.",
        )
    return key_id, key_secret


def get_razorpay_client():
    return razorpay.Client(auth=get_razorpay_credentials())


def create_payment_order(
    db: Session,
    payload: PaymentCreateRequest,
    current_user: User,
) -> PaymentCheckoutResponse:
    # Locking the order serializes concurrent "pay" clicks, so one order never gets two
    # Razorpay orders (the second request reuses the first one's pending payment).
    is_rental = payload.rental_order_id is not None
    if is_rental:
        statement = select(RentalOrder).where(
            RentalOrder.id == payload.rental_order_id,
            RentalOrder.student_id == current_user.id,
        )
    else:
        statement = select(Order).where(Order.id == payload.order_id, Order.user_id == current_user.id)
    order = db.scalar(statement.with_for_update())
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )
    if is_rental and order.payment_due:
        raise HTTPException(status_code=409, detail="This rental uses direct booking without gateway checkout.")
    if order.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only pending orders can be paid.",
        )
    if not Decimal("0.00") < order.total_amount <= Decimal("99999999.99"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Order amount is outside the supported payment range.",
        )

    if is_rental:
        payment_filter = Payment.rental_order_id == order.id
    else:
        payment_filter = (Payment.order_id == order.id) & (Payment.status == "pending")
    existing_payment = db.scalar(select(Payment).where(payment_filter, Payment.user_id == current_user.id))
    if is_rental and existing_payment is None:
        raise HTTPException(status_code=409, detail="Rental bookings do not start gateway checkout.")
    key_id, key_secret = get_razorpay_credentials()
    if existing_payment is not None:
        return PaymentCheckoutResponse(
            payment_id=existing_payment.id,
            provider="razorpay",
            provider_order_id=existing_payment.provider_order_id,
            amount=int(existing_payment.amount * 100),
            currency="INR",
            key_id=key_id,
        )

    amount_paise = int(order.total_amount * 100)
    client = razorpay.Client(auth=(key_id, key_secret))
    try:
        provider_order = client.order.create(
            data={
                "amount": amount_paise,
                "currency": "INR",
                "receipt": order.order_number,
                "notes": {
                    "internal_order_id": str(order.id),
                    "user_id": str(current_user.id),
                },
            }
        )
    except (BadRequestError, GatewayError, ServerError, RequestException):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not create a Razorpay payment order.",
        )

    if (
        not isinstance(provider_order, dict)
        or not isinstance(provider_order.get("id"), str)
        or not provider_order["id"]
    ):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Razorpay returned an invalid payment order.",
        )

    payment = Payment(
        order_id=order.id if not is_rental else None,
        rental_order_id=order.id if is_rental else None,
        user_id=current_user.id,
        provider="razorpay",
        provider_order_id=provider_order["id"],
        amount=order.total_amount,
        status="pending",
    )
    try:
        db.add(payment)
        db.commit()
        db.refresh(payment)
        return PaymentCheckoutResponse(
            payment_id=payment.id,
            provider="razorpay",
            provider_order_id=payment.provider_order_id,
            amount=amount_paise,
            currency="INR",
            key_id=key_id,
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A payment order with this provider ID already exists.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save the payment order.",
        )


def verify_payment(
    db: Session,
    payload: PaymentVerificationRequest,
    current_user: User,
) -> dict:
    payment = db.scalar(
        select(Payment)
        .where(
            Payment.id == payload.payment_id,
            Payment.user_id == current_user.id,
        )
        .with_for_update()
    )
    if payment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment not found.",
        )
    if payment.provider_order_id != payload.razorpay_order_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment order ID does not match.",
        )

    if payment.status == "paid" and payment.rental_order_id is None:
        order = db.get(Order, payment.order_id)
        if order is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Associated order not found.",
            )
        try:
            grant_order_entitlements(db, payment.user_id, order.id)
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not save payment verification.",
            )
        return {
            "message": "Payment has already been verified.",
            "payment": payment,
        }

    # "failed": an earlier attempt failed (payment.failed webhook) and the student retried in the
    # same Razorpay order. The retry is still checked with Razorpay below before it counts.
    if payment.status not in ("pending", "failed", "paid"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This payment cannot be verified.",
        )

    client = get_razorpay_client()
    try:
        client.utility.verify_payment_signature(
            {
                "razorpay_order_id": payload.razorpay_order_id,
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
            }
        )
    except SignatureVerificationError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Razorpay payment signature.",
        )
    except (BadRequestError, GatewayError, ServerError, RequestException):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not verify payment with Razorpay.",
        )

    if payment.status == "paid":
        if payment.provider_payment_id != payload.razorpay_payment_id:
            raise HTTPException(status_code=400, detail="Payment transaction ID does not match.")
        return {"message": "Payment has already been verified.", "payment": payment}

    try:
        provider_payment = client.payment.fetch(payload.razorpay_payment_id)
    except (BadRequestError, GatewayError, ServerError, RequestException):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not verify payment with Razorpay.",
        )

    if not isinstance(provider_payment, dict):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Razorpay returned an invalid payment response.",
        )

    if provider_payment.get("order_id") != payment.provider_order_id:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment does not belong to this Razorpay order.",
        )
    expected_amount = int(payment.amount * 100)
    if provider_payment.get("amount") != expected_amount:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment amount does not match the order.",
        )
    if provider_payment.get("currency") != "INR":
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment currency does not match.",
        )
    if provider_payment.get("status") != "captured":
        if payment.rental_order_id is not None and provider_payment.get("status") == "failed":
            if payment.status == "pending":
                payment.status = "failed"
                notification_events.payment_failed(db, payment)
                db.commit()
            raise HTTPException(status_code=409, detail="Razorpay reported a failed payment.")
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Payment is not captured yet. "
                "Check the payment status again later."
            ),
        )

    try:
        _mark_paid(db, payment, payload.razorpay_payment_id)
        db.commit()
        db.refresh(payment)
        return {
            "message": (
                notification_events.RENTAL_CONFIRMATION_MESSAGE if payment.rental_order_id
                else "Payment verified successfully."
            ),
            "payment": payment,
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This provider payment ID has already been recorded.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save payment verification.",
        )


def list_user_payments(db: Session, user_id: UUID, limit: int | None = None, offset: int = 0) -> list[Payment]:
    statement = (
        select(Payment)
        .where(Payment.user_id == user_id)
        .order_by(Payment.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(statement).all())


def get_user_payment(
    db: Session,
    user_id: UUID,
    payment_id: UUID,
) -> Payment:
    payment = db.scalar(
        select(Payment).where(
            Payment.id == payment_id,
            Payment.user_id == user_id,
        )
    )
    if payment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment not found.",
        )
    return payment


def list_all_payments(db: Session, limit: int | None = None, offset: int = 0) -> list[Payment]:
    return list(
        db.scalars(
            select(Payment).order_by(Payment.created_at.desc()).limit(limit).offset(offset)
        ).all()
    )

# =========================================================
# ADMIN: FULL REFUND THROUGH RAZORPAY
# =========================================================

def refund_payment(db: Session, payment_id: UUID, reason: str) -> Payment:
    """Refund a captured payment in full and withdraw what it bought."""
    payment = db.scalar(select(Payment).where(Payment.id == payment_id).with_for_update())
    if payment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found.")
    if payment.rental_order_id is not None:
        raise HTTPException(status_code=409, detail="This refund endpoint supports store orders only.")
    if payment.status != "paid" or not payment.provider_payment_id:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only completed payments can be refunded.",
        )

    client = get_razorpay_client()
    try:
        # The row lock is held until commit, so the same payment cannot be refunded twice.
        refund = client.payment.refund(
            payment.provider_payment_id,
            {
                "amount": int(payment.amount * 100),
                "speed": "normal",
                "receipt": f"refund-{payment.id}"[:40],
                "notes": {"reason": reason[:250]},
            },
        )
    except (BadRequestError, GatewayError, ServerError, RequestException) as error:
        db.rollback()
        logger.warning("Razorpay refund failed for payment %s: %s", payment.id, type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Razorpay could not process the refund. Check the payment in the Razorpay dashboard.",
        ) from error
    if not isinstance(refund, dict) or not isinstance(refund.get("id"), str):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Razorpay returned an invalid refund.",
        )

    payment.status = "refunded"
    payment.refund_id = refund["id"]
    payment.refund_reason = reason
    payment.refunded_at = datetime.now(IST)
    order = db.get(Order, payment.order_id)
    order.status = "cancelled"
    try:
        revoke_order_access(db, payment.user_id, order.id)
        referral_service.record_subscription_refund(db, payment)
        buyer = db.get(User, payment.user_id)
        notification_service.payment_refunded(
            db, buyer.email, buyer.name, order.order_number, payment.amount, refund["id"],
        )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        # The money has moved: keep the Razorpay refund id in the logs for reconciliation.
        logger.error("Refund %s issued for payment %s but could not be recorded.", refund["id"], payment_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="The refund was issued but could not be recorded.",
        )
    db.refresh(payment)
    return payment


# =========================================================
# SHARED: FINALIZE A CAPTURED PAYMENT
# =========================================================

def _mark_paid(db: Session, payment: Payment, provider_payment_id: str) -> None:
    """Record a captured payment and grant what was bought (caller commits)."""
    payment.provider_payment_id = provider_payment_id
    payment.status = "paid"
    payment.paid_at = datetime.now(IST)
    if payment.rental_order_id is not None:
        db.flush()
        rental_service.confirm_paid_rental(db, payment.rental_order_id)
        return
    order = db.get(Order, payment.order_id)
    if order.status == "pending":
        order.status = "confirmed"
    grant_order_entitlements(db, payment.user_id, order.id)
    referral_service.record_subscription_payment(db, order, payment)
    buyer = db.get(User, payment.user_id)
    notification_service.subscription_created(db, buyer, payment)
    notification_events.payment_succeeded(db, buyer, payment)
    notification_service.payment_received(
        db, buyer.email, buyer.name, order.order_number, payment.amount, provider_payment_id, payment.paid_at
    )


# =========================================================
# RAZORPAY WEBHOOK
# =========================================================

CAPTURE_EVENTS = {"payment.captured", "order.paid"}


def _verify_webhook_signature(raw_body: bytes, signature: str | None) -> None:
    secret = settings.RAZORPAY_WEBHOOK_SECRET
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Razorpay webhook secret is not configured.",
        )
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    if not signature or not hmac.compare_digest(expected, signature):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid webhook signature.",
        )


def _apply_payment_entity(db: Session, event_type: str, entity: dict) -> tuple[Payment | None, str]:
    provider_order_id = entity.get("order_id")
    if not isinstance(provider_order_id, str) or not provider_order_id:
        return None, "unknown_order"
    payment = db.scalar(
        select(Payment)
        .where(Payment.provider_order_id == provider_order_id)
        .with_for_update()
    )
    if payment is None:
        return None, "unknown_order"

    if event_type == "payment.failed":
        if payment.rental_order_id is not None:
            if entity.get("status") != "failed":
                return payment, "ignored"
            if entity.get("amount") != int(payment.amount * 100) or entity.get("currency") != "INR":
                return payment, "amount_mismatch"
        if payment.status == "pending":
            payment.status = "failed"
            notification_events.payment_failed(db, payment)
            return payment, "failed"
        return payment, "ignored"

    if payment.status == "paid":
        return payment, "already_paid"
    if payment.status == "refunded":
        return payment, "ignored"
    if entity.get("status") != "captured":
        return payment, "not_captured"
    if entity.get("amount") != int(payment.amount * 100) or entity.get("currency") != "INR":
        logger.error("Webhook amount/currency mismatch for payment %s.", payment.id)
        return payment, "amount_mismatch"

    provider_payment_id = entity.get("id")
    if not isinstance(provider_payment_id, str) or not 1 <= len(provider_payment_id) <= 150:
        return payment, "ignored"
    _mark_paid(db, payment, provider_payment_id)
    return payment, "paid"


def handle_razorpay_webhook(
    db: Session, raw_body: bytes, signature: str | None, event_id: str | None
) -> dict:
    """Verify, de-duplicate and apply a Razorpay webhook. Safe to receive more than once."""
    _verify_webhook_signature(raw_body, signature)
    try:
        event = json.loads(raw_body)
        event_type = event["event"]
        if not isinstance(event_type, str):
            raise ValueError("Invalid event type")
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook payload."
        ) from error

    event_id = event_id or hashlib.sha256(raw_body).hexdigest()
    record = db.scalar(
        insert(PaymentEvent).values(provider_event_id=event_id, event_type=event_type[:60], outcome="ignored")
        .on_conflict_do_nothing(index_elements=[PaymentEvent.provider_event_id])
        .returning(PaymentEvent)
    )
    if record is None:
        return {"status": "duplicate"}

    payment, outcome = None, "ignored"
    entity = ((event.get("payload") or {}).get("payment") or {}).get("entity")
    if isinstance(entity, dict) and (event_type in CAPTURE_EVENTS or event_type == "payment.failed"):
        payment, outcome = _apply_payment_entity(db, event_type, entity)

    record.payment_id = payment.id if payment else None
    record.outcome = outcome
    db.commit()
    return {"status": outcome}
