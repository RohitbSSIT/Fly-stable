"""Admin overview figures and student account management."""

from datetime import date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import String, case, cast, func, or_, select
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.mentorship_booking import MentorshipBooking
from app.models.mock_exam import MockExam
from app.models.mock_exam_configuration import MockExamConfiguration
from app.models.psychometric_assessment import PsychometricAssessment
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.psychometric_result import PsychometricResult
from app.models.question import Question
from app.models.rental_order import RentalOrder
from app.models.subject import Subject
from app.models.student_profile import StudentProfile
from app.models.subscription import Subscription
from app.models.user import User
from app.schemas.admin import (
    AccountStatus, AdminStudentDirectoryItem, AnalyticsGranularity, AssessmentActivity, SortOrder, StudentRentalStatus, StudentSort,
    SubscriptionStatus,
)
from app.services import admin_analytics_service as analytics, notification_events
from app.services.auth_service import revoke_all_refresh_tokens
from app.services.subscription_service import active_subscription_filter


def overview(
    db: Session, start_date: date | None = None, end_date: date | None = None, granularity: AnalyticsGranularity = "day",
) -> dict:
    now = datetime.now(IST)
    first_day, last_day = analytics.date_window(start_date, end_date, now)
    diagnostics = analytics.system_diagnostics(db, now)
    if diagnostics["postgresql"]["status"] == "unavailable":
        raise HTTPException(status_code=503, detail={"message": "Overview data is unavailable.", "system_diagnostics": diagnostics})
    economics = analytics.revenue_summary(db, now)
    count = lambda statement: db.scalar(statement) or 0  # noqa: E731
    students = count(select(func.count()).select_from(User).where(User.role == "student"))
    return {
        "students": students,
        "active_subscriptions": count(
            select(func.count(func.distinct(Subscription.user_id))).where(*active_subscription_filter())
        ),
        "published_exams": count(select(func.count()).select_from(MockExam).where(MockExam.is_published.is_(True))),
        # Subjects whose subject-wise mock exam students can see.
        "live_mock_exams": count(
            select(func.count())
            .select_from(MockExamConfiguration)
            .join(Subject, Subject.id == MockExamConfiguration.subject_id)
            .where(MockExamConfiguration.is_active.is_(True), Subject.is_active.is_(True))
        ),
        "active_questions": count(select(func.count()).select_from(Question).where(Question.is_active.is_(True))),
        "pending_rentals": count(
            select(func.count()).select_from(RentalOrder).where(RentalOrder.status == "pending")
        ),
        "pending_bookings": count(
            select(func.count())
            .select_from(MentorshipBooking)
            .where(MentorshipBooking.booking_status == "pending")
        ),
        "paid_payments": economics["collected_payments"],
        "revenue": economics["total_collected"],
        "as_of": now,
        "revenue_summary": economics,
        "fleet_readiness": analytics.fleet_readiness(db, now, students),
        "mission_duration": analytics.mission_duration(db, first_day, last_day, now),
        "growth_telemetry": analytics.growth_telemetry(db, first_day, last_day, now, granularity),
        "system_diagnostics": diagnostics,
    }


def list_students(
    db: Session, search: str | None, limit: int, offset: int, *,
    account_status: AccountStatus | None = None,
    subscription_status: SubscriptionStatus | None = None,
    registered_from: date | None = None,
    registered_to: date | None = None,
    rental_status: StudentRentalStatus | None = None,
    assessment_activity: AssessmentActivity | None = None,
    assessment_type: str | None = None,
    sort_by: StudentSort = "created_at",
    sort_order: SortOrder = "desc",
) -> tuple[list[AdminStudentDirectoryItem], int]:
    students = select(User.id).outerjoin(
        StudentProfile, StudentProfile.user_id == User.id,
    ).where(User.role == "student")
    if search and (term := search.strip()):
        students = students.where(
            or_(*(column.icontains(term, autoescape=True) for column in (
                User.name, User.email, User.phone, StudentProfile.student_id, cast(User.id, String),
            )))
        )
    if account_status:
        students = students.where(User.status == account_status)
    now = datetime.now(IST)
    subscriptions = select(Subscription.id).where(Subscription.user_id == User.id).correlate(User)
    subscription_state = case(
        (subscriptions.where(*active_subscription_filter(now)).exists(), "active"),
        (subscriptions.where(Subscription.status == "active", Subscription.starts_at > now).exists(), "upcoming"),
        (subscriptions.where(Subscription.status == "active", Subscription.ends_at <= now).exists(), "expired"),
        (subscriptions.where(Subscription.status == "cancelled").exists(), "cancelled"),
        else_="none",
    )
    if subscription_status:
        students = students.where(subscription_state == subscription_status)
    latest_rental = select(RentalOrder.status).where(RentalOrder.student_id == User.id).correlate(User).order_by(
        RentalOrder.created_at.desc(), RentalOrder.id.desc(),
    ).limit(1).scalar_subquery()
    if rental_status == "none":
        students = students.where(latest_rental.is_(None))
    elif rental_status not in (None, "all"):
        students = students.where(latest_rental == rental_status)
    if assessment_activity or assessment_type:
        attempts = (
            select(PsychometricAttempt.id).join(PsychometricAssessment)
            .where(PsychometricAttempt.student_id == User.id).correlate(User)
        )
        if assessment_type:
            attempts = attempts.where(PsychometricAssessment.assessment_type == assessment_type)
        if assessment_activity == "completed":
            attempts = attempts.join(PsychometricResult).where(PsychometricResult.status == "completed")
        if assessment_activity == "in_progress":
            attempts = attempts.where(PsychometricAttempt.status == "in_progress")
        students = students.where(~attempts.exists() if assessment_activity == "none" else attempts.exists())
    if registered_from:
        students = students.where(User.created_at >= datetime.combine(registered_from, time.min, IST))
    if registered_to and registered_to != date.max:
        students = students.where(User.created_at < datetime.combine(registered_to + timedelta(days=1), time.min, IST))
    columns = {
        "created_at": User.created_at, "name": func.lower(User.name), "email": User.email,
        "phone": User.phone, "status": User.status, "student_id": StudentProfile.student_id,
    }
    column = columns[sort_by]
    ordered = column.asc() if sort_order == "asc" else column.desc()
    total = db.scalar(select(func.count()).select_from(students.subquery()))
    statement = students.with_only_columns(User, StudentProfile.student_id, subscription_state, latest_rental).order_by(
        ordered.nulls_last(), User.id,
    ).limit(limit).offset(offset)
    rows = db.execute(statement).all()
    if not rows:
        return [], total
    activity = {
        user_id: (count, last_at)
        for user_id, count, last_at in db.execute(
            select(PsychometricAttempt.student_id, func.count(), func.max(PsychometricAttempt.started_at))
            .where(PsychometricAttempt.student_id.in_([row[0].id for row in rows]))
            .group_by(PsychometricAttempt.student_id)
        )
    }
    return [
        AdminStudentDirectoryItem(
            id=user.id, student_id=student_id, name=user.name, email=user.email, phone=user.phone,
            status=user.status, email_verified=user.email_verified, phone_verified=user.phone_verified,
            created_at=user.created_at, last_login_at=user.last_login_at, subscription_status=sub_status,
            latest_rental_status=rental, assessment_attempts=activity.get(user.id, (0, None))[0],
            last_assessment_at=activity.get(user.id, (0, None))[1],
        )
        for user, student_id, sub_status, rental in rows
    ], total


def set_student_status(db: Session, user_id: UUID, new_status: str) -> User:
    student = db.scalar(select(User).where(User.id == user_id, User.role == "student"))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    student.status = new_status
    db.commit()
    if new_status != "active":
        # Signing out every session makes the change take effect immediately.
        revoke_all_refresh_tokens(db, student)
    db.refresh(student)
    return student


def review_student_application(
    db: Session, student_id: UUID, reviewer_id: UUID, review_status: str,
) -> StudentProfile:
    profile = db.scalar(
        select(StudentProfile).join(User, User.id == StudentProfile.user_id)
        .where(StudentProfile.user_id == student_id, User.role == "student").with_for_update(of=StudentProfile)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student application not found.")
    if profile.application_status != review_status:
        profile.application_status = review_status
        profile.application_reviewed_at = datetime.now(IST)
        profile.application_reviewer_id = reviewer_id
        notification_events.application_reviewed(db, profile, review_status)
    db.commit()
    db.refresh(profile)
    return profile
