"""Build inbox messages from successful business workflows."""

from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.mentorship_booking import MentorshipBooking
from app.models.order import Order
from app.models.payment import Payment
from app.models.rental_order import RentalOrder
from app.models.student_profile import StudentProfile
from app.models.subscription import Subscription
from app.models.subscription_plan import SubscriptionPlan
from app.models.user import User
from app.services.notification_service import AdminEvent, StudentEvent, publish_admin_event, publish_student_event


def _mentorship_metadata(booking: MentorshipBooking) -> dict:
    return {
        "booking_id": str(booking.id), "purpose_id": str(booking.purpose_id), "purpose_name": booking.purpose_name,
        "session_type": booking.purpose_name, "mentor_id": None, "mentor_name": booking.mentor_name,
        "session_date": booking.session_date.isoformat(), "start_time": booking.start_time.isoformat(),
        "end_time": booking.end_time.isoformat(), "duration_minutes": booking.duration_minutes,
        "booking_status": booking.booking_status,
    }


def mentorship_booked(db: Session, booking: MentorshipBooking) -> None:
    publish_admin_event(
        db, AdminEvent.MENTORSHIP_BOOKED, "New mentorship booking", "A student has booked a mentorship session.",
        "mentorship_booking", booking.id, student_id=booking.student_id,
        metadata={
            **_mentorship_metadata(booking), "student_id": str(booking.student_id),
            "student_name": booking.student_name, "created_at": booking.created_at.isoformat(),
        },
    )


def mentorship_cancelled_by_student(db: Session, booking: MentorshipBooking) -> None:
    """The student cancelled their own booking: the administrators are told once (MED-04).

    A booking is cancelled only from an open state under its row lock, and the admin inbox's unique key
    (recipient, event, booking) absorbs any repeat.
    """
    publish_admin_event(
        db, AdminEvent.MENTORSHIP_CANCELLED, "Mentorship cancelled by student",
        f"{booking.student_name} cancelled their {booking.purpose_name} session.",
        "mentorship_booking", booking.id, student_id=booking.student_id,
        metadata={
            **_mentorship_metadata(booking), "student_id": str(booking.student_id),
            "student_name": booking.student_name, "cancelled_by": "student",
        },
    )


_MENTORSHIP_STATES = {
    "confirmed": (StudentEvent.MENTORSHIP_CONFIRMED, "Mentorship confirmed", "Your mentorship session has been confirmed."),
    "unavailable": (StudentEvent.MENTORSHIP_REJECTED, "Mentorship unavailable", "Your requested mentorship session is unavailable."),
    "cancelled": (StudentEvent.MENTORSHIP_CANCELLED, "Mentorship cancelled", "Your mentorship session has been cancelled."),
    "completed": (StudentEvent.MENTORSHIP_COMPLETED, "Mentorship completed", "Your mentorship session has been marked complete."),
}


def mentorship_updated(db: Session, booking: MentorshipBooking, previous_status: str) -> None:
    event_type, title, message = (
        _MENTORSHIP_STATES.get(booking.booking_status)
        if previous_status != booking.booking_status else None
    ) or (StudentEvent.MENTORSHIP_UPDATED, "Mentorship updated", "Your mentorship booking details have changed.")
    publish_student_event(
        db, booking.student_id, event_type, title, message, "mentorship_booking", booking.id, occurrence_id=uuid4(),
        metadata={**_mentorship_metadata(booking), "previous_status": previous_status},
    )
    if booking.booking_status == "completed" and previous_status != "completed":
        publish_admin_event(
            db, AdminEvent.MENTORSHIP_COMPLETED, "Mentorship completed",
            "A confirmed mentorship session has reached its scheduled end time.",
            "mentorship_booking", booking.id, student_id=booking.student_id,
            metadata={
                **_mentorship_metadata(booking),
                "student_id": str(booking.student_id),
                "student_name": booking.student_name,
            },
        )


def plan_selected(db: Session, student: User, plan: SubscriptionPlan, order: Order) -> None:
    publish_admin_event(
        db, AdminEvent.PLAN_SELECTED, "New student plan selection", f"A student has selected {plan.name}.",
        "order", order.id, student_id=student.id,
        metadata={
            "student_id": str(student.id), "student_name": student.name, "plan_id": str(plan.id),
            "plan_name": plan.name, "duration_days": plan.duration_days, "price": str(order.total_amount),
            "order_id": str(order.id), "subscription_id": None, "payment_status": "pending",
            "subscription_status": "not_created", "selected_at": order.created_at.isoformat(),
        },
    )


def payment_succeeded(db: Session, student: User, payment: Payment) -> None:
    publish_admin_event(
        db, AdminEvent.PAYMENT_SUCCESS, "Payment received", "A verified student payment has been received.",
        "payment", payment.id, student_id=student.id,
        metadata={
            "student_id": str(student.id), "student_name": student.name, "order_id": str(payment.order_id),
            "payment_id": str(payment.id), "amount": str(payment.amount), "payment_status": payment.status,
            "paid_at": payment.paid_at.isoformat(),
        },
    )


def payment_failed(db: Session, payment: Payment) -> None:
    publish_student_event(
        db, payment.user_id, StudentEvent.PAYMENT_FAILED, "Payment unsuccessful",
        "Your payment attempt was unsuccessful. Check the order before trying again.",
        "payment", payment.id,
        metadata={"order_id": str(payment.rental_order_id or payment.order_id), "payment_status": payment.status},
    )


def subscription_activated(db: Session, subscription: Subscription, plan_name: str) -> None:
    publish_student_event(
        db, subscription.user_id, StudentEvent.SUBSCRIPTION_ACTIVATED, "Subscription activated",
        f"Your subscription to {plan_name} has been activated.", "subscription", subscription.id,
        metadata={
            "plan_id": str(subscription.plan_id), "plan_name": plan_name, "order_id": str(subscription.order_id),
            "subscription_status": subscription.status, "payment_status": "paid",
            "starts_at": subscription.starts_at.isoformat(), "ends_at": subscription.ends_at.isoformat(),
        },
    )


def subscription_cancelled(db: Session, subscription: Subscription, reason: str) -> None:
    publish_student_event(
        db, subscription.user_id, StudentEvent.SUBSCRIPTION_CANCELLED, "Subscription cancelled",
        "Your subscription has been cancelled.", "subscription", subscription.id,
        metadata={"subscription_status": subscription.status, "reason": reason},
    )


_RENTAL_STUDENT_STATES = {
    "confirmed": StudentEvent.RENTAL_CONFIRMED,
    "approved": StudentEvent.RENTAL_APPROVED,
    "rejected": StudentEvent.RENTAL_REJECTED,
    "cancelled": StudentEvent.RENTAL_CANCELLED,
    "shipped": StudentEvent.RENTAL_SHIPPED,
    "returned": StudentEvent.RENTAL_RETURNED,
}
RENTAL_CONFIRMATION_MESSAGE = "Your rental order has been confirmed successfully!"


def rental_updated(db: Session, order: RentalOrder) -> None:
    publish_student_event(
        db, order.student_id, _RENTAL_STUDENT_STATES[order.status], f"Rental {order.status}",
        RENTAL_CONFIRMATION_MESSAGE if order.status == "confirmed" else (
            f"Your rental request {order.order_number} has been marked {order.status}."
        ),
        "rental_order", order.id,
        metadata={"order_number": order.order_number, "rental_status": order.status, "payment_status": order.payment_status},
    )


def application_reviewed(db: Session, profile: StudentProfile, review_status: str) -> None:
    event_type = StudentEvent.APPLICATION_APPROVED if review_status == "approved" else StudentEvent.APPLICATION_REJECTED
    publish_student_event(
        db, profile.user_id, event_type, f"Application {review_status}",
        f"Your application has been {review_status}.", "student_application", profile.id,
        occurrence_id=uuid4(), metadata={"application_status": review_status},
    )


def application_verified(db: Session, student: User) -> None:
    """The student has just verified both email and phone: their application is submitted.

    Callers hold the student's row lock while setting the flag, so concurrent verifications see each
    other's result and this runs once; the admin inbox's unique key also absorbs any repeat.
    """
    if student.role != "student" or not (student.email_verified and student.phone_verified):
        return
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == student.id))
    if profile is not None:
        application_submitted(db, student, profile)


def application_submitted(db: Session, student: User, profile: StudentProfile) -> None:
    publish_admin_event(
        db, AdminEvent.APPLICATION_SUBMITTED, "New student application",
        "A student has submitted their profile for review.", "student_application", profile.id,
        student_id=student.id, metadata={"student_name": student.name, "application_status": "pending"},
    )
