"""Persistent admin inbox and post-commit transactional emails.

Mentorship sends no email: the admin contacts students personally.

Emails are queued on the database session and sent only after it commits, so a rolled-back change
never emails anyone. Sending happens on a background thread and never fails or slows the request.
In development without SMTP settings, emails are printed in the backend terminal instead.
"""

import logging
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Literal, TypeVar
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, event, func, literal, not_, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.email import EmailConfigurationError, EmailDeliveryError, send_email, smtp_configured
from app.core.timezone import IST
from app.models.admin_access import Admin, AdminAccessRequest, AdminNotification, SuperAdmin
from app.models.admin_user import AdminUser
from app.models.payment import Payment
from app.models.rental_order import RentalOrder
from app.models.rental_order_item import RentalOrderItem
from app.models.rental_product import RentalProduct
from app.models.subscription import Subscription
from app.models.subscription_plan import SubscriptionPlan
from app.models.student_notification import StudentNotification
from app.models.user import User

logger = logging.getLogger(__name__)

_PENDING = "pending_emails"
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="email")


class AdminEvent(StrEnum):
    ADMIN_ACCESS_REQUEST_CREATED = "ADMIN_ACCESS_REQUEST_CREATED"
    SUBSCRIPTION_CREATED = "SUBSCRIPTION_CREATED"
    RENTAL_REQUEST_CREATED = "RENTAL_REQUEST_CREATED"
    RENTAL_PAYMENT_SUCCESS = "RENTAL_PAYMENT_SUCCESS"
    RENTAL_CONFIRMED = "RENTAL_CONFIRMED"
    RENTAL_CANCELLED = "RENTAL_CANCELLED"
    RENTAL_RETURNED = "RENTAL_RETURNED"
    MENTORSHIP_BOOKED = "MENTORSHIP_BOOKED"
    MENTORSHIP_CANCELLED = "MENTORSHIP_CANCELLED"
    MENTORSHIP_COMPLETED = "MENTORSHIP_COMPLETED"
    PLAN_SELECTED = "PLAN_SELECTED"
    PAYMENT_SUCCESS = "PAYMENT_SUCCESS"
    APPLICATION_SUBMITTED = "APPLICATION_SUBMITTED"


class StudentEvent(StrEnum):
    MENTORSHIP_CONFIRMED = "MENTORSHIP_CONFIRMED"
    MENTORSHIP_REJECTED = "MENTORSHIP_REJECTED"
    MENTORSHIP_CANCELLED = "MENTORSHIP_CANCELLED"
    MENTORSHIP_COMPLETED = "MENTORSHIP_COMPLETED"
    MENTORSHIP_UPDATED = "MENTORSHIP_UPDATED"
    REFERRAL_REGISTERED = "REFERRAL_REGISTERED"
    REFERRAL_VERIFIED = "REFERRAL_VERIFIED"
    REFERRAL_ELIGIBLE = "REFERRAL_ELIGIBLE"
    REFERRAL_APPROVED = "REFERRAL_APPROVED"
    REFERRAL_REJECTED = "REFERRAL_REJECTED"
    SUBSCRIPTION_ACTIVATED = "SUBSCRIPTION_ACTIVATED"
    SUBSCRIPTION_CANCELLED = "SUBSCRIPTION_CANCELLED"
    PAYMENT_FAILED = "PAYMENT_FAILED"
    RENTAL_CONFIRMED = "RENTAL_CONFIRMED"
    RENTAL_APPROVED = "RENTAL_APPROVED"
    RENTAL_REJECTED = "RENTAL_REJECTED"
    RENTAL_CANCELLED = "RENTAL_CANCELLED"
    RENTAL_SHIPPED = "RENTAL_SHIPPED"
    RENTAL_RETURNED = "RENTAL_RETURNED"
    APPLICATION_APPROVED = "APPLICATION_APPROVED"
    APPLICATION_REJECTED = "APPLICATION_REJECTED"


def publish_admin_event(
    db: Session, event_type: AdminEvent, title: str, message: str, entity_type: str, entity_id: UUID,
    *, student_id: UUID | None = None, metadata: dict | None = None, request_id: UUID | None = None,
    actor_id: UUID | None = None,
) -> None:
    """Store one inbox entry per eligible recipient in the caller's business transaction.

    `actor_id` is the administrator who caused the event: they already know, so they are left out (LOW-05).
    Every other eligible administrator is still told; events with no acting administrator reach everyone.
    """
    recipients = select(SuperAdmin.user_id).where(SuperAdmin.is_active.is_(True))
    if event_type != AdminEvent.ADMIN_ACCESS_REQUEST_CREATED:
        recipients = recipients.union_all(
            select(Admin.user_id).where(
                Admin.is_active.is_(True),
                select(AdminAccessRequest.id).where(
                    AdminAccessRequest.admin_account_id == Admin.id,
                    AdminAccessRequest.status == "Approved",
                ).exists(),
            )
        )

    table = AdminNotification.__table__
    fields = {
        "event_type": event_type.value, "title": title, "message": message, "entity_type": entity_type,
        "entity_id": entity_id, "student_id": student_id, "metadata": metadata or {}, "request_id": request_id,
    }
    rows = select(
        func.gen_random_uuid(), AdminUser.id,
        *(literal(value, type_=table.c[name].type) for name, value in fields.items()),
    ).where(AdminUser.id.in_(recipients), AdminUser.status == "active", AdminUser.email_verified.is_(True))
    if actor_id is not None:
        rows = rows.where(AdminUser.id != actor_id)
    db.execute(
        insert(table).from_select(["id", "recipient_id", *fields], rows)
        .on_conflict_do_nothing(constraint="uq_admin_notification_event")
    )


def publish_student_event(
    db: Session, student_id: UUID, event_type: StudentEvent, title: str, message: str,
    entity_type: str, entity_id: UUID, *, metadata: dict, occurrence_id: UUID | None = None,
) -> None:
    db.execute(
        insert(StudentNotification.__table__).values(
            recipient_id=student_id, event_type=event_type.value, title=title, message=message,
            entity_type=entity_type, entity_id=entity_id, occurrence_id=occurrence_id or entity_id,
            metadata=metadata,
        ).on_conflict_do_nothing(constraint="uq_student_notification_event")
    )


Notification = TypeVar("Notification", AdminNotification, StudentNotification)


def _inbox_query(model: type[Notification], recipient_id: UUID):
    query = select(model).where(model.recipient_id == recipient_id)
    if model is AdminNotification:
        query = query.options(joinedload(AdminNotification.request))
    return query


# Notification Center filters (the same groups the portal shows).
NotificationCategory = Literal[
    "approvals", "payment", "subscription", "mentorship_booking", "rental_order", "admin_access_request", "other",
]
PaymentStatusFilter = Literal["paid", "pending", "failed", "not_required", "refunded"]
_SEARCHED_METADATA = ("student_name", "student_email", "plan_name", "order_number", "purpose_name", "mentor_name")


def _category_filter(model: type[Notification], category: NotificationCategory):
    approvals = or_(
        model.entity_type.in_(("admin_access_request", "student_application")),
        model.event_type.regexp_match("APPROV|REJECT|CONFIRM"),
    )
    payment_event = or_(model.entity_type == "payment", model.event_type.contains("PAYMENT"))
    subscription = or_(model.entity_type == "subscription", model.event_type == "PLAN_SELECTED")
    if category == "approvals":
        return approvals
    if category == "payment":
        return or_(payment_event, model.event_metadata.has_key("payment_id"))
    if category == "subscription":
        return subscription
    if category == "other":
        return and_(
            not_(approvals), not_(payment_event), not_(subscription),
            model.entity_type.not_in(("mentorship_booking", "rental_order")),
        )
    return model.entity_type == category


def _search_filter(model: type[Notification], text: str):
    pattern = "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    fields = [
        model.title, model.message, model.event_metadata["products"].astext,
        *(model.event_metadata[key].astext for key in _SEARCHED_METADATA),
    ]
    matches = [field.ilike(pattern, escape="\\") for field in fields]
    if model is AdminNotification:
        matches.append(
            select(AdminAccessRequest.id).where(
                AdminAccessRequest.id == AdminNotification.request_id,
                or_(AdminAccessRequest.name.ilike(pattern, escape="\\"), AdminAccessRequest.email.ilike(pattern, escape="\\")),
            ).exists()
        )
    return or_(*matches)


def list_notifications(
    db: Session, model: type[Notification], recipient_id: UUID, *, limit: int, offset: int,
    is_read: bool | None, event_type: StrEnum | None, category: NotificationCategory | None = None,
    payment_status: PaymentStatusFilter | None = None, search: str | None = None,
    created_after: datetime | None = None,
) -> list[Notification]:
    query = _inbox_query(model, recipient_id)
    if created_after is not None:
        query = query.where(model.created_at >= created_after)
    if is_read is not None:
        query = query.where(model.read_at.is_not(None) if is_read else model.read_at.is_(None))
    if event_type is not None:
        query = query.where(model.event_type == event_type.value)
    if category is not None:
        query = query.where(_category_filter(model, category))
    if payment_status is not None:
        # Older entries may say "successful" for a paid payment.
        values = ("paid", "successful") if payment_status == "paid" else (payment_status,)
        query = query.where(func.lower(model.event_metadata["payment_status"].astext).in_(values))
    if search and search.strip():
        query = query.where(_search_filter(model, search.strip()))
    query = query.order_by(model.created_at.desc(), model.id).offset(offset).limit(limit)
    return list(db.scalars(query))


def get_notification(
    db: Session, model: type[Notification], recipient_id: UUID, notification_id: UUID,
) -> Notification:
    notification = db.scalar(_inbox_query(model, recipient_id).where(model.id == notification_id))
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return notification


def unread_count(db: Session, model: type[Notification], recipient_id: UUID) -> int:
    return db.scalar(
        select(func.count()).select_from(model).where(model.recipient_id == recipient_id, model.read_at.is_(None))
    )


def mark_notification_read(
    db: Session, model: type[Notification], recipient_id: UUID, notification_id: UUID,
) -> Notification:
    notification = db.scalar(
        update(model).where(
            model.recipient_id == recipient_id, model.id == notification_id,
        ).values(read_at=func.coalesce(model.read_at, func.now())).returning(model)
    )
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found.")
    db.commit()
    return notification


def mark_all_notifications_read(db: Session, model: type[Notification], recipient_id: UUID) -> int:
    result = db.execute(
        update(model).where(model.recipient_id == recipient_id, model.read_at.is_(None)).values(read_at=func.now())
    )
    db.commit()
    return result.rowcount


def subscription_created(db: Session, student: User, payment: Payment) -> None:
    row = db.execute(
        select(Subscription, SubscriptionPlan.name).join(SubscriptionPlan).where(
            Subscription.order_id == payment.order_id, Subscription.status == "active",
            Subscription.is_trial.is_(False),
        )
    ).one_or_none()
    if row is None:
        return
    subscription, plan_name = row
    publish_admin_event(
        db, AdminEvent.SUBSCRIPTION_CREATED, "New student subscription",
        f"A student has successfully subscribed to {plan_name}.", "subscription", subscription.id,
        student_id=student.id,
        metadata={
            "student_id": str(student.id), "student_name": student.name, "student_email": student.email,
            "subscription_id": str(subscription.id), "plan_name": plan_name, "amount": str(payment.amount),
            "payment_id": str(payment.id), "payment_status": payment.status,
            "subscription_status": subscription.status, "starts_at": subscription.starts_at.isoformat(),
            "ends_at": subscription.ends_at.isoformat(),
        },
    )


_RENTAL_EVENTS = {
    "confirmed": (AdminEvent.RENTAL_CONFIRMED, "Rental confirmed", "The rental order has been confirmed."),
    "returned": (AdminEvent.RENTAL_RETURNED, "Rental returned", "The rental equipment has been marked as returned."),
}


def rental_event(
    db: Session, order: RentalOrder, student: User, products: Sequence[RentalProduct] | None = None,
    *, actor_id: UUID | None = None,
) -> None:
    event_details = _RENTAL_EVENTS.get(order.status)
    if event_details is None:
        return
    event_type, title, message = event_details
    if products is None:
        products = db.scalars(
            select(RentalProduct).join(RentalOrderItem).where(RentalOrderItem.rental_order_id == order.id)
            .order_by(RentalProduct.id)
        ).all()
    if event_type == AdminEvent.RENTAL_CONFIRMED and any(
        product.product_code.upper().replace("-", "").startswith("CX3") for product in products
    ):
        title = "CX-3 Flight Computer rental confirmed"
    publish_admin_event(
        db, event_type, title, message, "rental_order", order.id, student_id=student.id, actor_id=actor_id,
        metadata={
            "student_id": str(student.id), "student_name": student.name, "student_email": student.email,
            "rental_order_id": str(order.id), "order_number": order.order_number,
            "products": [{"product_id": str(product.id), "product_name": product.name} for product in products],
            "duration_days": (order.end_date - order.start_date).days + 1,
            "start_date": order.start_date.isoformat(), "end_date": order.end_date.isoformat(),
            "amount": str(order.total_amount), "payment_status": order.payment_status, "rental_status": order.status,
        },
    )


@dataclass(frozen=True)
class Email:
    to: str
    subject: str
    body: str


def queue_email(db: Session, to: str, subject: str, body: str) -> None:
    db.info.setdefault(_PENDING, []).append(Email(to, subject, body))


@event.listens_for(Session, "after_commit")
def _send_after_commit(session: Session) -> None:
    for email in session.info.pop(_PENDING, []):
        dispatch(email)


@event.listens_for(Session, "after_rollback")
def _discard_after_rollback(session: Session) -> None:
    session.info.pop(_PENDING, None)


def dispatch(email: Email) -> None:
    if smtp_configured():
        _executor.submit(_send, email)
    elif settings.APP_ENV == "development":
        print("\n" + "=" * 50)
        print("FLY STABLE - DEVELOPMENT EMAIL")
        print(f"To: {email.to}\nSubject: {email.subject}\n\n{email.body}")
        print("=" * 50 + "\n")
    else:
        logger.warning("SMTP is not configured; the '%s' email was not sent.", email.subject)


def _send(email: Email) -> None:
    try:
        send_email(email.to, email.subject, email.body)
    except (EmailConfigurationError, EmailDeliveryError):
        logger.warning("The '%s' email could not be delivered.", email.subject)
    except Exception:  # a background thread must never die silently
        logger.exception("Unexpected error while sending the '%s' email.", email.subject)


def _money(amount: Decimal) -> str:
    return f"₹{amount:,.2f}"


def _when(value: datetime | None) -> str:
    return (value or datetime.now(IST)).astimezone(IST).strftime("%d %b %Y, %I:%M %p IST")


# ------------------------------------------------------------------ messages


def payment_received(db: Session, to: str, name: str, order_number: str, amount: Decimal, provider_payment_id: str, paid_at: datetime | None) -> None:
    queue_email(
        db,
        to,
        f"Payment received - Fly Stable order {order_number}",
        f"Hello {name},\n\n"
        f"We received your payment of {_money(amount)} for order {order_number}.\n"
        f"Payment reference: {provider_payment_id}\nDate: {_when(paid_at)}\n\n"
        "Your purchase is now active in your Fly Stable account.\n\nFly Stable",
    )


def payment_refunded(db: Session, to: str, name: str, order_number: str, amount: Decimal, refund_id: str) -> None:
    queue_email(
        db,
        to,
        f"Refund issued - Fly Stable order {order_number}",
        f"Hello {name},\n\n"
        f"We refunded {_money(amount)} for order {order_number} (refund reference {refund_id}).\n"
        "Razorpay returns the money to the original payment method, usually within 5-7 working days.\n"
        "Access bought with this order has ended.\n\nFly Stable",
    )


RENTAL_STATUS_TEXT = {
    "approved": "has been approved. We will let you know when it ships.",
    "rejected": "could not be approved. Please check your KYC documents or contact us.",
    "shipped": "has been shipped.",
    "returned": "has been marked as returned. Thank you!",
    "cancelled": "has been cancelled.",
}


def rental_status_changed(db: Session, to: str, name: str, order_number: str, new_status: str, note: str | None) -> None:
    text = RENTAL_STATUS_TEXT.get(new_status, f"is now {new_status}.")
    queue_email(
        db,
        to,
        f"Rental {order_number}: {new_status}",
        f"Hello {name},\n\nYour rental request {order_number} {text}\n"
        + (f"\nNote from the team: {note}\n" if note else "")
        + "\nFly Stable",
    )
