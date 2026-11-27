"""Mentorship: purposes with prices, and purpose-based session bookings (no online payment).

A student picks an active purpose, a date from today to one calendar month ahead and a start time
between 10:00 and 22:00 IST (hourly steps). Every session lasts 60 minutes. A student may not book
overlapping sessions across purposes, while different students may book the same purpose and time.
The admin confirms, marks a session unavailable (and contacts the student personally), moves it to
an agreed time, completes or cancels it. No email is sent.
"""

import logging
from datetime import date, datetime, time, timedelta
from uuid import UUID

from dateutil.relativedelta import relativedelta
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.timezone import IST, today_ist
from app.models.mentor_slot import MentorSlot
from app.models.mentorship_booking import MentorshipBooking
from app.models.mentorship_purpose import MentorshipPurpose
from app.models.order_item import OrderItem
from app.models.user import User
from app.schemas.mentorship import (
    MentorshipBookingAdminUpdate,
    MentorshipBookingCreate,
    MentorshipPurposeCreate,
    MentorshipPurposeUpdate,
)
from app.services import notification_events
from app.services.idempotency_service import reserve_student_request

logger = logging.getLogger(__name__)

DAY_START = time(10, 0)
DAY_END = time(22, 0)
SLOT_STEP_MINUTES = 60
DURATION_MINUTES = 60
# Statuses that hold time for a student's bookings across all mentorship purposes.
BLOCKING_STATUSES = ("pending", "confirmed", "unavailable")
# Status changes the admin can make.
ADMIN_TRANSITIONS = {
    "pending": {"confirmed", "rejected", "unavailable", "cancelled"},
    "unavailable": {"pending", "confirmed", "rejected", "cancelled"},
    "rejected": {"pending", "confirmed", "cancelled"},
    "confirmed": {"rejected", "unavailable", "completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}
# The session can still be moved or cancelled.
OPEN_STATUSES = ("pending", "unavailable", "confirmed")

# Order item type of bookings paid with the former flow (kept for their payments and refunds).
BOOKING_ITEM_TYPE = "mentorship_booking"


class MentorshipServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def complete_overdue_bookings(
    db: Session,
    now: datetime | None = None,
    *,
    student_id: UUID | None = None,
    booking_id: UUID | None = None,
) -> int:
    """Complete only confirmed sessions whose scheduled IST end time has passed."""
    now = now or datetime.now(IST)
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware.")
    now_ist = now.astimezone(IST)
    statement = (
        select(MentorshipBooking)
        .where(
            MentorshipBooking.booking_status == "confirmed",
            or_(
                MentorshipBooking.session_date < now_ist.date(),
                and_(
                    MentorshipBooking.session_date == now_ist.date(),
                    MentorshipBooking.end_time <= now_ist.time().replace(tzinfo=None),
                ),
            ),
        )
    )
    if student_id is not None:
        statement = statement.where(MentorshipBooking.student_id == student_id)
    if booking_id is not None:
        statement = statement.where(MentorshipBooking.id == booking_id)

    changed = 0
    rows = db.scalars(statement.with_for_update(skip_locked=True)).all()
    for booking in rows:
        previous = booking.booking_status
        booking.booking_status = "completed"
        booking.completed_at = now_ist
        notification_events.mentorship_updated(db, booking, previous)
        changed += 1
    if changed:
        db.commit()
    return changed


# ------------------------------------------------------------------ former paid bookings


def mark_order_bookings_paid(db: Session, order_id: UUID) -> None:
    """Mark the bookings paid for by an order as paid (caller commits). Former flow only."""
    booking_ids = db.scalars(
        select(OrderItem.item_id).where(
            OrderItem.order_id == order_id, OrderItem.item_type == BOOKING_ITEM_TYPE
        )
    ).all()
    for booking in db.scalars(
        select(MentorshipBooking).where(MentorshipBooking.id.in_(booking_ids)).with_for_update()
    ):
        if booking.payment_status != "paid":
            booking.payment_status = "paid"
            if booking.booking_status == "cancelled":
                logger.warning("Payment captured for cancelled mentorship booking %s; refund it.", booking.id)


def refund_order_bookings(db: Session, order_id: UUID) -> None:
    """Mark the bookings of a refunded order refunded; open sessions are cancelled (caller commits)."""
    booking_ids = db.scalars(
        select(OrderItem.item_id).where(
            OrderItem.order_id == order_id, OrderItem.item_type == BOOKING_ITEM_TYPE
        )
    ).all()
    for booking in db.scalars(
        select(MentorshipBooking).where(MentorshipBooking.id.in_(booking_ids)).with_for_update()
    ):
        booking.payment_status = "refunded"
        if booking.booking_status in OPEN_STATUSES:
            booking.booking_status = "cancelled"
            if booking.slot_id is not None:
                slot = db.scalar(select(MentorSlot).where(MentorSlot.id == booking.slot_id).with_for_update())
                if slot is not None:
                    slot.is_booked = False


# ------------------------------------------------------------------ booking rules


def booking_window() -> dict:
    first = today_ist()
    return {
        "first_date": first,
        # One calendar month (31 Jan -> 28/29 Feb), not a fixed number of days.
        "last_date": first + relativedelta(months=1),
        "day_start": DAY_START,
        "day_end": DAY_END,
        "slot_step_minutes": SLOT_STEP_MINUTES,
        "durations": [DURATION_MINUTES],
        "timezone": "Asia/Kolkata",
    }


def _end_time(start: time, duration_minutes: int) -> time:
    return (datetime.combine(date.min, start) + timedelta(minutes=duration_minutes)).time()


def _check_time(session_date: date, start: time, duration_minutes: int) -> time:
    """Validate the date, start time and duration; return the end time."""
    window = booking_window()
    if not window["first_date"] <= session_date <= window["last_date"]:
        raise MentorshipServiceError(
            422,
            f"Choose a date from {window['first_date']:%d %b %Y} to {window['last_date']:%d %b %Y}.",
        )
    if duration_minutes != DURATION_MINUTES:
        raise MentorshipServiceError(422, "A session lasts exactly 60 minutes.")
    if start.second or start.microsecond or start.minute % SLOT_STEP_MINUTES:
        raise MentorshipServiceError(422, "Sessions start on the hour.")
    start_at = datetime.combine(session_date, start)
    if start < DAY_START or start_at + timedelta(minutes=duration_minutes) > datetime.combine(session_date, DAY_END):
        raise MentorshipServiceError(422, "Sessions run between 10:00 AM and 10:00 PM.")
    if datetime.combine(session_date, start, tzinfo=IST) <= datetime.now(IST):
        raise MentorshipServiceError(422, "This time has already passed.")
    return _end_time(start, duration_minutes)


def _taken_for_student(db: Session, student_id: UUID, session_date: date, exclude_id: UUID | None = None):
    """(start, end) of the student's active bookings, across every mentorship purpose."""
    statement = select(MentorshipBooking.start_time, MentorshipBooking.end_time).where(
        MentorshipBooking.student_id == student_id,
        MentorshipBooking.session_date == session_date,
        MentorshipBooking.booking_status.in_(BLOCKING_STATUSES),
    )
    if exclude_id is not None:
        statement = statement.where(MentorshipBooking.id != exclude_id)
    return db.execute(statement).all()


def _overlaps(taken, start: time, end: time) -> bool:
    return any(other_start < end and other_end > start for other_start, other_end in taken)


def _lock_purpose(db: Session, purpose_id: UUID) -> MentorshipPurpose | None:
    # Keep the selected purpose row locked while validating and creating its booking.
    return db.scalar(select(MentorshipPurpose).where(MentorshipPurpose.id == purpose_id).with_for_update())


def _lock_student(db: Session, student_id: UUID) -> User | None:
    # All booking and rescheduling paths lock this row before checking the student's bookings.
    # This serializes simultaneous requests even when they target different purposes.
    return db.scalar(select(User).where(User.id == student_id).with_for_update(key_share=True))


# ------------------------------------------------------------------ purposes


def list_active_purposes(db: Session) -> list[MentorshipPurpose]:
    return list(
        db.scalars(
            select(MentorshipPurpose)
            .where(MentorshipPurpose.is_active.is_(True))
            .order_by(MentorshipPurpose.price, MentorshipPurpose.name)
        )
    )


def list_all_purposes(db: Session) -> list[MentorshipPurpose]:
    return list(
        db.scalars(select(MentorshipPurpose).order_by(MentorshipPurpose.is_active.desc(), MentorshipPurpose.name))
    )


def _check_unique_name(db: Session, name: str, exclude_id: UUID | None = None) -> None:
    statement = select(MentorshipPurpose.id).where(func.lower(MentorshipPurpose.name) == name.lower())
    if exclude_id is not None:
        statement = statement.where(MentorshipPurpose.id != exclude_id)
    if db.scalar(statement) is not None:
        raise MentorshipServiceError(409, "A purpose with this name already exists.")


def _save_purpose(db: Session, purpose: MentorshipPurpose) -> MentorshipPurpose:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise MentorshipServiceError(409, "A purpose with this name already exists.") from error
    db.refresh(purpose)
    return purpose


def create_purpose(db: Session, payload: MentorshipPurposeCreate) -> MentorshipPurpose:
    _check_unique_name(db, payload.name)
    purpose = MentorshipPurpose(**payload.model_dump())
    db.add(purpose)
    return _save_purpose(db, purpose)


def update_purpose(db: Session, purpose_id: UUID, payload: MentorshipPurposeUpdate) -> MentorshipPurpose:
    purpose = db.get(MentorshipPurpose, purpose_id)
    if purpose is None:
        raise MentorshipServiceError(404, "Purpose not found.")
    changes = {field: value for field, value in payload.model_dump(exclude_unset=True).items() if value is not None}
    if not changes:
        raise MentorshipServiceError(400, "Send at least one field to change.")
    if "name" in changes:
        _check_unique_name(db, changes["name"], exclude_id=purpose.id)
    for field, value in changes.items():
        setattr(purpose, field, value)
    return _save_purpose(db, purpose)


# ------------------------------------------------------------------ student


def availability(db: Session, purpose_id: UUID, session_date: date, duration_minutes: int, student_id: UUID) -> list[dict]:
    """Every 60-minute start time of the day, marked available or not for this student."""
    purpose = db.get(MentorshipPurpose, purpose_id)
    if purpose is None or not purpose.is_active:
        raise MentorshipServiceError(404, "Purpose not found.")
    window = booking_window()
    if not window["first_date"] <= session_date <= window["last_date"]:
        raise MentorshipServiceError(
            422,
            f"Choose a date from {window['first_date']:%d %b %Y} to {window['last_date']:%d %b %Y}.",
        )
    if duration_minutes != DURATION_MINUTES:
        raise MentorshipServiceError(422, "A session lasts exactly 60 minutes.")
    taken = _taken_for_student(db, student_id, session_date)
    now = datetime.now(IST)
    slots = []
    start_at = datetime.combine(session_date, DAY_START)
    while start_at + timedelta(minutes=duration_minutes) <= datetime.combine(session_date, DAY_END):
        start, end = start_at.time(), (start_at + timedelta(minutes=duration_minutes)).time()
        slots.append(
            {
                "start_time": start,
                "end_time": end,
                "available": start_at.replace(tzinfo=IST) > now and not _overlaps(taken, start, end),
            }
        )
        start_at += timedelta(minutes=SLOT_STEP_MINUTES)
    return slots


def create_booking(
    db: Session, student: User, payload: MentorshipBookingCreate, idempotency_key: UUID | None = None,
) -> MentorshipBooking:
    locked_student = _lock_student(db, student.id)
    if locked_student is None:
        db.rollback()
        raise MentorshipServiceError(404, "Student not found.")
    booking_id, replay = reserve_student_request(
        db, student.id, "mentorship_booking", idempotency_key, payload.model_dump(mode="json"),
    )
    if replay:
        return get_booking(db, booking_id)
    purpose = _lock_purpose(db, payload.purpose_id)
    if purpose is None or not purpose.is_active:
        db.rollback()
        raise MentorshipServiceError(404, "This purpose is not available for booking.")
    try:
        end = _check_time(payload.session_date, payload.start_time, payload.duration_minutes)
    except MentorshipServiceError:
        db.rollback()
        raise
    if _overlaps(_taken_for_student(db, locked_student.id, payload.session_date), payload.start_time, end):
        db.rollback()
        raise MentorshipServiceError(
            409,
            "You already have a mentorship session booked during this time. Please select another time slot.",
        )
    booking = MentorshipBooking(
        id=booking_id,
        student_id=locked_student.id,
        student_name=locked_student.name,
        student_email=locked_student.email,
        student_mobile=locked_student.phone,
        purpose_id=purpose.id,
        purpose_name=purpose.name,
        purpose_description=purpose.description,
        amount=purpose.price,
        session_date=payload.session_date,
        start_time=payload.start_time,
        end_time=end,
        duration_minutes=payload.duration_minutes,
        payment_status="not_required",
        booking_status="pending",
    )
    db.add(booking)
    db.flush()
    notification_events.mentorship_booked(db, booking)
    db.commit()
    db.refresh(booking)
    return booking


def list_my_bookings(db: Session, student_id: UUID, limit: int | None, offset: int) -> list[MentorshipBooking]:
    complete_overdue_bookings(db, student_id=student_id)
    return list(
        db.scalars(
            select(MentorshipBooking)
            .where(MentorshipBooking.student_id == student_id)
            .order_by(
                MentorshipBooking.session_date.desc(), MentorshipBooking.start_time.desc(), MentorshipBooking.id
            )
            .limit(limit)
            .offset(offset)
        )
    )


def list_upcoming_sessions(db: Session, student_id: UUID, limit: int, offset: int) -> list[MentorshipBooking]:
    complete_overdue_bookings(db, student_id=student_id)
    now = datetime.now(IST)
    return list(db.scalars(
        select(MentorshipBooking)
        .where(
            MentorshipBooking.student_id == student_id,
            MentorshipBooking.booking_status.in_(("pending", "confirmed")),
            or_(
                MentorshipBooking.session_date > now.date(),
                and_(
                    MentorshipBooking.session_date == now.date(),
                    MentorshipBooking.start_time >= now.time(),
                ),
            ),
        )
        .order_by(MentorshipBooking.session_date, MentorshipBooking.start_time, MentorshipBooking.id)
        .limit(limit)
        .offset(offset)
    ))


def cancel_booking(db: Session, student_id: UUID, booking_id: UUID) -> MentorshipBooking:
    booking = db.scalar(
        select(MentorshipBooking)
        .where(MentorshipBooking.id == booking_id, MentorshipBooking.student_id == student_id)
        .with_for_update()
    )
    if booking is None:
        raise MentorshipServiceError(404, "Booking not found.")
    if booking.booking_status not in OPEN_STATUSES:
        db.rollback()
        raise MentorshipServiceError(409, f"A {booking.booking_status} booking cannot be cancelled.")
    if datetime.combine(booking.session_date, booking.start_time, tzinfo=IST) <= datetime.now(IST):
        db.rollback()
        raise MentorshipServiceError(409, "This session has already started.")
    booking.booking_status = "cancelled"
    notification_events.mentorship_cancelled_by_student(db, booking)
    db.commit()
    db.refresh(booking)
    return booking


# ------------------------------------------------------------------ admin


def list_bookings(db: Session, status: str | None, limit: int, offset: int) -> dict:
    complete_overdue_bookings(db)
    statement = select(MentorshipBooking)
    if status is not None:
        statement = statement.where(MentorshipBooking.booking_status == status)
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    items = list(
        db.scalars(
            statement.order_by(
                MentorshipBooking.session_date.desc(), MentorshipBooking.start_time.desc(), MentorshipBooking.id
            )
            .limit(limit)
            .offset(offset)
        )
    )
    return {"items": items, "total": total}


def get_my_booking(db: Session, student_id: UUID, booking_id: UUID) -> MentorshipBooking:
    """One of the student's own bookings; anyone else's is reported as not found."""
    complete_overdue_bookings(db, student_id=student_id, booking_id=booking_id)
    booking = db.scalar(
        select(MentorshipBooking).where(MentorshipBooking.id == booking_id, MentorshipBooking.student_id == student_id)
    )
    if booking is None:
        raise MentorshipServiceError(404, "Booking not found.")
    return booking


def get_booking(db: Session, booking_id: UUID) -> MentorshipBooking:
    complete_overdue_bookings(db, booking_id=booking_id)
    booking = db.get(MentorshipBooking, booking_id)
    if booking is None:
        raise MentorshipServiceError(404, "Booking not found.")
    return booking


def update_booking(db: Session, booking_id: UUID, payload: MentorshipBookingAdminUpdate) -> MentorshipBooking:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise MentorshipServiceError(400, "Send at least one field to change.")
    booking = db.scalar(select(MentorshipBooking).where(MentorshipBooking.id == booking_id))
    if booking is None:
        raise MentorshipServiceError(404, "Booking not found.")

    reschedule = any(changes.get(field) is not None for field in ("session_date", "start_time", "duration_minutes"))
    if reschedule:
        # Keep the same student-then-purpose lock order as new bookings, then re-read the booking.
        _lock_student(db, booking.student_id)
        _lock_purpose(db, booking.purpose_id)
    booking = db.scalar(
        select(MentorshipBooking)
        .where(MentorshipBooking.id == booking_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    new_status = changes.get("booking_status")
    previous_status = booking.booking_status
    previous_schedule = (booking.session_date, booking.start_time, booking.duration_minutes, booking.meeting_link)
    if new_status is not None and new_status != previous_status:
        if new_status not in ADMIN_TRANSITIONS[booking.booking_status]:
            db.rollback()
            raise MentorshipServiceError(409, f"A {booking.booking_status} booking cannot become {new_status}.")
        # A session is completed only once its scheduled end time (IST) has passed (MED-01).
        if new_status == "completed" and datetime.combine(booking.session_date, booking.end_time, tzinfo=IST) > datetime.now(IST):
            db.rollback()
            raise MentorshipServiceError(409, "A session can be marked completed only after it has ended.")

    if reschedule:
        if booking.booking_status not in OPEN_STATUSES:
            db.rollback()
            raise MentorshipServiceError(409, f"A {booking.booking_status} booking cannot be moved.")
        session_date = changes.get("session_date") or booking.session_date
        start = changes.get("start_time") or booking.start_time
        duration = DURATION_MINUTES
        try:
            end = _check_time(session_date, start, duration)
        except MentorshipServiceError:
            db.rollback()
            raise
        if _overlaps(
            _taken_for_student(db, booking.student_id, session_date, exclude_id=booking.id), start, end
        ):
            db.rollback()
            raise MentorshipServiceError(
                409, "This student already has a mentorship session booked during this time."
            )
        booking.session_date, booking.start_time, booking.end_time = session_date, start, end
        booking.duration_minutes = duration

    if new_status is not None:
        if new_status == "completed" and previous_status != "completed":
            booking.completed_at = datetime.now(IST)
        booking.booking_status = new_status
    if "meeting_link" in changes:
        booking.meeting_link = (changes["meeting_link"] or "").strip() or None
    if "mentor_name" in changes:
        booking.mentor_name = changes["mentor_name"]
    if booking.booking_status != previous_status or previous_schedule != (
        booking.session_date, booking.start_time, booking.duration_minutes, booking.meeting_link,
    ):
        notification_events.mentorship_updated(db, booking, previous_status)
    db.commit()
    db.refresh(booking)
    return booking
