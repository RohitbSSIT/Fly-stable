"""Admin analytics from recorded transactions and learning activity."""

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from time import perf_counter

from fastapi import HTTPException
from sqlalchemy import Date, cast, distinct, func, literal, select, union_all
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.admin_access import AdminNotification
from app.models.exam_attempt import ExamAttempt
from app.models.mock_exam_attempt import MockExamAttempt
from app.models.order import Order
from app.models.payment import Payment
from app.models.payment_event import PaymentEvent
from app.models.practice_answer import PracticeAnswer
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.rental_order import RentalOrder
from app.models.rental_order_item import RentalOrderItem
from app.models.rental_product import RentalProduct
from app.models.student_notification import StudentNotification
from app.models.study_progress import StudyProgress
from app.models.user import User
from app.schemas.admin import AnalyticsGranularity


ACTIVITY_SOURCES = (
    ("practice_answer", PracticeAnswer.user_id, PracticeAnswer.answered_at),
    ("module_started", StudyProgress.user_id, StudyProgress.started_at),
    ("module_completed", StudyProgress.user_id, StudyProgress.completed_at),
    ("mock_exam_started", ExamAttempt.student_id, ExamAttempt.started_at),
    ("subject_mock_exam_started", MockExamAttempt.student_id, MockExamAttempt.started_at),
    ("assessment_started", PsychometricAttempt.student_id, PsychometricAttempt.started_at),
    ("assessment_submitted", PsychometricAttempt.student_id, PsychometricAttempt.submitted_at),
)


def date_window(start_date: date | None, end_date: date | None, now: datetime) -> tuple[date, date]:
    last_day = end_date or now.date()
    first_day = start_date or date.fromordinal(max(1, last_day.toordinal() - 29))
    if last_day > now.date() or not 0 <= (last_day - first_day).days < 366:
        raise HTTPException(status_code=422, detail="Choose an inclusive date window of 1 to 366 days ending by today.")
    return first_day, last_day


def revenue_summary(db: Session, now: datetime) -> dict:
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    verified = (
        Payment.paid_at <= now, Payment.provider_payment_id.is_not(None),
        Payment.refunded_at.is_(None), Payment.refund_id.is_(None), Payment.amount > 0,
    )
    cancelled_store_order = select(Order.id).where(Order.id == Payment.order_id, Order.status == "cancelled").exists()
    cancelled_rental = select(RentalOrder.id).where(
        RentalOrder.id == Payment.rental_order_id, RentalOrder.status == "cancelled",
    ).exists()
    paid, collected, month, paid_records = db.execute(
        select(
            func.count().filter(*verified),
            func.sum(Payment.amount).filter(*verified),
            func.sum(Payment.amount).filter(*verified, Payment.paid_at >= month_start),
            func.count(),
        ).where(Payment.status == "paid", ~cancelled_store_order, ~cancelled_rental)
    ).one()
    refunded_count, refunded_amount = db.execute(
        select(func.count(), func.sum(Payment.amount)).where(Payment.status == "refunded")
    ).one()
    unverified = paid_records - paid
    return {
        "total_collected": collected or Decimal("0.00"),
        "month_to_date_collected": month or Decimal("0.00"),
        "collected_payments": paid,
        "verification_status": "incomplete" if unverified else ("verified" if paid else "no_collections"),
        "unverified_paid_records": unverified,
        "settlement_summary": {
            "status": "unavailable",
            "refunded_amount": refunded_amount or Decimal("0.00"),
            "refunded_payments": refunded_count,
            "detail": "Refunds come from payment records. Gateway payout and settlement reconciliation data is unavailable.",
        },
    }


def _activity(start: datetime, end: datetime):
    return union_all(*(
        select(student_id.label("student_id"), timestamp.label("occurred_at")).where(
            timestamp >= start, timestamp < end,
        )
        for _, student_id, timestamp in ACTIVITY_SOURCES
    )).subquery()


def fleet_readiness(db: Session, now: datetime, registered_students: int) -> dict:
    activity = _activity(now - timedelta(days=30), now)
    user = distinct(activity.c.student_id)
    daily, weekly, monthly = db.execute(
        select(
            func.count(user).filter(activity.c.occurred_at >= now - timedelta(days=1)),
            func.count(user).filter(activity.c.occurred_at >= now - timedelta(days=7)),
            func.count(user),
        ).select_from(activity).join(User, User.id == activity.c.student_id).where(User.role == "student")
    ).one()
    return {
        "registered_students": registered_students,
        "daily_active_users": daily,
        "weekly_active_users": weekly,
        "monthly_active_users": monthly,
        "dau_mau_percentage": round(daily * 100 / monthly, 2) if monthly else None,
    }


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, IST)


def _bucket_start(day: date, granularity: AnalyticsGranularity) -> date:
    if granularity == "week":
        return day - timedelta(days=day.weekday())
    if granularity == "month":
        return day.replace(day=1)
    return day


def growth_telemetry(
    db: Session, first_day: date, last_day: date, now: datetime, granularity: AnalyticsGranularity,
) -> dict:
    start, end = _day_start(first_day), min(_day_start(last_day + timedelta(days=1)), now)

    def bucket(column):
        return cast(func.date_trunc(granularity, func.timezone(IST.key, column)), Date)

    registrations = dict(db.execute(
        select(bucket(User.created_at).label("day"), func.count())
        .where(User.role == "student", User.created_at >= start, User.created_at < end)
        .group_by("day")
    ).all())
    activity = _activity(start, end)
    engagement = {
        day: (active, events)
        for day, active, events in db.execute(
            select(bucket(activity.c.occurred_at).label("day"), func.count(distinct(activity.c.student_id)), func.count())
            .join(User, User.id == activity.c.student_id)
            .where(User.role == "student").group_by("day")
        )
    }
    days = dict.fromkeys(
        _bucket_start(first_day + timedelta(days=offset), granularity)
        for offset in range((last_day - first_day).days + 1)
    )
    return {
        "start_date": first_day,
        "end_date": last_day,
        "granularity": granularity,
        "activity_sources": [name for name, *_ in ACTIVITY_SOURCES],
        "points": [
            {
                "date": day, "label": day.isoformat(), "registrations": registrations.get(day, 0),
                "active_students": engagement.get(day, (0, 0))[0], "activity_events": engagement.get(day, (0, 0))[1],
            }
            for day in days
        ],
    }


def mission_duration(db: Session, first_day: date, last_day: date, now: datetime) -> dict:
    start, end = _day_start(first_day), min(_day_start(last_day + timedelta(days=1)), now)
    durations = union_all(*(
        select(func.extract("epoch", model.submitted_at - model.started_at).label("seconds"))
        .where(
            model.status == completed, model.started_at >= start, model.started_at < end,
            model.submitted_at > model.started_at, model.submitted_at <= end,
            model.submitted_at < model.expires_at,
        )
        for model, completed in ((ExamAttempt, "completed"), (MockExamAttempt, "submitted"))
    )).subquery()
    average, count = db.execute(select(func.avg(durations.c.seconds), func.count())).one()
    return {"average_mock_exam_seconds": round(float(average), 2) if average is not None else None,
            "mock_exam_sample_count": count}


def _probe(db: Session, statement, detail: str, failure: str, *, failure_status: str = "degraded") -> dict:
    start = perf_counter()
    try:
        with db.begin_nested():
            db.execute(statement).first()
    except SQLAlchemyError as exc:
        if isinstance(exc, DBAPIError) and exc.connection_invalidated:
            db.rollback()
        return {"status": failure_status, "detail": failure, "response_time_ms": round((perf_counter() - start) * 1000, 2)}
    return {"status": "operational", "detail": detail, "response_time_ms": round((perf_counter() - start) * 1000, 2)}


def system_diagnostics(db: Session, now: datetime) -> dict:
    database = _probe(db, select(literal(1)), "PostgreSQL query succeeded.", "PostgreSQL query failed.",
                      failure_status="unavailable")
    diagnostics = {
        "backend_api": {"status": "operational", "detail": "The authenticated overview handler responded."},
        "authentication": {"status": "operational", "detail": "This request passed admin authentication and authorization."},
        "postgresql": database,
    }
    if database["status"] == "unavailable":
        for service in ("notification_service", "rental_service", "payment_integration"):
            diagnostics[service] = {"status": "unavailable", "detail": "PostgreSQL is required for this check."}
        return diagnostics

    diagnostics["notification_service"] = _probe(
        db, select(
            select(StudentNotification.id).limit(1).scalar_subquery(),
            select(AdminNotification.id).limit(1).scalar_subquery(),
        ), "In-app notification stores are reachable.", "An in-app notification store could not be read.",
    )
    diagnostics["rental_service"] = _probe(
        db, select(RentalOrder.id).join(RentalOrderItem).join(RentalProduct).limit(1),
        "Rental inventory and order storage is reachable.", "Rental inventory or order storage could not be read.",
    )
    try:
        with db.begin_nested():
            last_event = db.scalar(
                select(PaymentEvent.received_at)
                .where(PaymentEvent.outcome == "paid", PaymentEvent.payment_id.is_not(None), PaymentEvent.received_at <= now)
                .order_by(PaymentEvent.received_at.desc()).limit(1)
            )
    except SQLAlchemyError:
        diagnostics["payment_integration"] = {"status": "degraded", "detail": "Payment webhook records could not be read."}
    else:
        recent = last_event is not None and now - last_event <= timedelta(days=1)
        diagnostics["payment_integration"] = {
            "status": "operational" if recent else "unavailable",
            "detail": "A verified capture webhook was processed in the past 24 hours." if recent
            else "Recent verified capture webhooks are unavailable. Live gateway health is unmeasured.",
            "last_verified_at": last_event,
        }
    return diagnostics
