"""Subscription plans, checkout orders, free trials and subscription activation."""

from datetime import datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.payment import Payment
from app.models.student_request_key import StudentRequestKey
from app.models.subscription import Subscription
from app.models.subscription_plan import SubscriptionPlan
from app.models.user import User
from app.schemas.subscription import PlanCreate, PlanUpdate
from app.services import notification_events
from app.services.idempotency_service import reserve_student_request
from app.services.order_service import format_order


PLAN_ITEM_TYPE = "subscription_plan"


def _not_found(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)


# ---------------------------------------------------------------- plans

def list_active_plans(db: Session) -> list[SubscriptionPlan]:
    statement = (
        select(SubscriptionPlan)
        .where(SubscriptionPlan.is_active.is_(True))
        .order_by(SubscriptionPlan.price, SubscriptionPlan.name)
    )
    return list(db.scalars(statement))


def list_all_plans(db: Session) -> list[SubscriptionPlan]:
    return list(db.scalars(select(SubscriptionPlan).order_by(SubscriptionPlan.name)))


def get_plan(db: Session, plan_id: UUID, *, active_only: bool = False) -> SubscriptionPlan:
    plan = db.get(SubscriptionPlan, plan_id)
    if plan is None or (active_only and not plan.is_active):
        raise _not_found("Subscription plan not found.")
    return plan


def create_plan(db: Session, payload: PlanCreate) -> SubscriptionPlan:
    plan = SubscriptionPlan(**payload.model_dump())
    db.add(plan)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A plan with this code already exists.",
        ) from error
    db.refresh(plan)
    return plan


def update_plan(db: Session, plan_id: UUID, payload: PlanUpdate) -> SubscriptionPlan:
    plan = get_plan(db, plan_id)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least one field to update.",
        )
    for field, value in changes.items():
        if value is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{field} cannot be null.",
            )
        setattr(plan, field, value)
    db.commit()
    db.refresh(plan)
    return plan


# ---------------------------------------------------------------- checkout and trial

# A checkout attempt that ended without payment: the next checkout starts over with a new order.
_ENDED_UNPAID = frozenset({"cancelled", "failed"})


def create_checkout_order(db: Session, user: User, plan_id: UUID, idempotency_key: UUID | None = None) -> dict:
    """Return the student's pending order for a plan, creating one only when none can be reused (LOW-07).

    The price always comes from the database. Checkouts for one student are serialized on their user row, so
    a double click, a retry, a refresh or two tabs all get the same pending order (and so the same Razorpay
    order once paying starts, see payment_service.create_payment_order) instead of piling up duplicates.
    An order is reused only while it is still pending, is for exactly this plan at today's price and has
    no paid or refunded payment; paid, cancelled or failed orders are never reused. No time-based expiry is
    assumed: an order stops being reusable only when its status says so. PLAN_SELECTED is published only for
    a new order; payment and subscription events still come from verified payments.
    """
    _lock_user(db, user.id)
    reserved_id, replay = reserve_student_request(db, user.id, "subscription_checkout", idempotency_key, {
        "plan_id": str(plan_id),
    })
    if replay:
        replayed = db.get(Order, reserved_id)
        if replayed is not None and replayed.status not in _ENDED_UNPAID:
            db.commit()
            return format_order(db, replayed)
        # The attempt this key made has since ended unpaid: treat the retry as a new checkout.
    plan = get_plan(db, plan_id, active_only=True)
    order = _reusable_checkout_order(db, user.id, plan)
    if order is None:
        order = Order(
            id=reserved_id if not replay else uuid4(),
            user_id=user.id,
            order_number=f"SUB-{uuid4().hex[:16].upper()}",
            total_amount=plan.price,
            status="pending",
        )
        db.add(order)
        db.flush()
        db.add(
            OrderItem(
                order_id=order.id,
                item_type=PLAN_ITEM_TYPE,
                item_id=plan.id,
                quantity=1,
                unit_price=plan.price,
                total_amount=plan.price,
            )
        )
        notification_events.plan_selected(db, user, plan, order)
    if idempotency_key is not None and order.id != reserved_id:
        # A retry of this request must return the order it was given, not a fresh one.
        db.execute(
            update(StudentRequestKey)
            .where(
                StudentRequestKey.student_id == user.id,
                StudentRequestKey.operation == "subscription_checkout",
                StudentRequestKey.key == idempotency_key,
            )
            .values(resource_id=order.id)
        )
    db.commit()
    db.refresh(order)
    return format_order(db, order)


def _reusable_checkout_order(db: Session, user_id: UUID, plan: SubscriptionPlan) -> Order | None:
    """The newest pending order holding only this plan at its current price and not paid (caller holds the lock)."""
    other_items = select(OrderItem.id).where(
        OrderItem.order_id == Order.id,
        or_(OrderItem.item_type != PLAN_ITEM_TYPE, OrderItem.item_id != plan.id, OrderItem.quantity != 1,
            OrderItem.unit_price != plan.price),
    )
    this_plan = select(OrderItem.id).where(
        OrderItem.order_id == Order.id, OrderItem.item_type == PLAN_ITEM_TYPE, OrderItem.item_id == plan.id,
    )
    settled = select(Payment.id).where(Payment.order_id == Order.id, Payment.status.in_(("paid", "refunded")))
    return db.scalar(
        select(Order)
        .where(
            Order.user_id == user_id,
            Order.status == "pending",
            Order.total_amount == plan.price,
            this_plan.exists(),
            ~other_items.exists(),
            ~settled.exists(),
        )
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(1)
        # Waits for a payment being recorded on it right now; a row that stops matching is skipped.
        .with_for_update(of=Order)
    )


def _lock_user(db: Session, user_id: UUID) -> None:
    # Serializes subscription changes for one user (no overlapping activations).
    db.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True))


def _current_access_end(db: Session, user_id: UUID, now: datetime) -> datetime:
    latest_end = db.scalar(
        select(func.max(Subscription.ends_at)).where(
            Subscription.user_id == user_id,
            Subscription.status == "active",
            Subscription.ends_at > now,
        )
    )
    return max(latest_end, now) if latest_end else now


def start_trial(db: Session, user: User, plan_id: UUID) -> Subscription:
    plan = get_plan(db, plan_id, active_only=True)
    if plan.trial_days <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This plan does not offer a free trial.",
        )

    _lock_user(db, user.id)
    if db.scalar(
        select(Subscription.id).where(
            Subscription.user_id == user.id, Subscription.is_trial.is_(True)
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The free trial has already been used.",
        )

    now = datetime.now(IST)
    subscription = Subscription(
        user_id=user.id,
        plan_id=plan.id,
        is_trial=True,
        status="active",
        starts_at=now,
        ends_at=now + timedelta(days=plan.trial_days),
    )
    db.add(subscription)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The free trial has already been used.",
        ) from error
    db.refresh(subscription)
    return subscription


def cancel_order_subscriptions(db: Session, order_id: UUID) -> None:
    """End the subscription bought with an order that was refunded (caller commits)."""
    for subscription in db.scalars(
        select(Subscription).where(Subscription.order_id == order_id, Subscription.status == "active").with_for_update()
    ):
        subscription.status = "cancelled"
        notification_events.subscription_cancelled(db, subscription, "refunded")


def activate_order_subscriptions(db: Session, user_id: UUID, order_id: UUID) -> None:
    """Start the subscription bought with a paid order (no commit; safe to call twice).

    A new period starts when the user's current access ends, so renewals stack.
    """
    plan_ids = db.scalars(
        select(OrderItem.item_id).where(
            OrderItem.order_id == order_id, OrderItem.item_type == PLAN_ITEM_TYPE
        )
    ).all()
    if not plan_ids:
        return

    _lock_user(db, user_id)
    if db.scalar(select(Subscription.id).where(Subscription.order_id == order_id)):
        return

    plan = db.get(SubscriptionPlan, plan_ids[0])
    starts_at = _current_access_end(db, user_id, datetime.now(IST))
    subscription = Subscription(
        user_id=user_id,
        plan_id=plan.id,
        order_id=order_id,
        is_trial=False,
        status="active",
        starts_at=starts_at,
        ends_at=starts_at + timedelta(days=plan.duration_days),
    )
    db.add(subscription)
    db.flush()
    notification_events.subscription_activated(db, subscription, plan.name)


# ---------------------------------------------------------------- queries

def active_subscription_filter(now: datetime | None = None):
    """Conditions for a subscription that grants access right now."""
    now = now or datetime.now(IST)
    return (
        Subscription.status == "active",
        Subscription.starts_at <= now,
        Subscription.ends_at > now,
    )


def has_active_subscription(db: Session, user_id: UUID) -> bool:
    return db.scalar(
        select(Subscription.id)
        .where(Subscription.user_id == user_id, *active_subscription_filter())
        .limit(1)
    ) is not None


def list_user_subscriptions(db: Session, user_id: UUID) -> list[Subscription]:
    statement = (
        select(Subscription)
        .where(Subscription.user_id == user_id)
        .order_by(Subscription.starts_at.desc())
    )
    return list(db.scalars(statement))


def list_subscriptions(db: Session, *, limit: int, offset: int) -> list[Subscription]:
    statement = (
        select(Subscription)
        .order_by(Subscription.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(statement))


def get_subscription(db: Session, subscription_id: UUID) -> Subscription:
    subscription = db.get(Subscription, subscription_id)
    if subscription is None:
        raise _not_found("Subscription not found.")
    return subscription


def cancel_subscription(db: Session, subscription_id: UUID) -> Subscription:
    subscription = db.get(Subscription, subscription_id, with_for_update=True)
    if subscription is None:
        raise _not_found("Subscription not found.")
    if subscription.status != "cancelled":
        subscription.status = "cancelled"
        notification_events.subscription_cancelled(db, subscription, "admin_cancelled")
    db.commit()
    db.refresh(subscription)
    return subscription
