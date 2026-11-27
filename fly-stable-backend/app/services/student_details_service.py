"""Read-only projections of the records associated with a registered student."""

from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.book import Book
from app.models.exam_answer import ExamAnswer
from app.models.exam_attempt import ExamAttempt
from app.models.mock_exam import MockExam
from app.models.mock_exam_attempt import MockExamAttempt
from app.models.mock_exam_question import MockExamQuestion
from app.models.module import Module
from app.models.order_item import OrderItem
from app.models.payment import Payment
from app.models.practice_answer import PracticeAnswer
from app.models.student_profile import StudentProfile
from app.models.study_progress import StudyProgress
from app.models.subject import Subject
from app.models.user import User
from app.repositories.psychometric_repository import list_student_history
from app.schemas.admin import AdminStudentResponse, AdminStudentSubscription
from app.schemas.psychometric import ASSESSMENT_TYPES
from app.services.mentorship_service import list_my_bookings
from app.services.practice_service import subject_performance
from app.services.psychometric_service import student_result_view
from app.services.rental_service import list_rental_orders
from app.services.subscription_service import PLAN_ITEM_TYPE, list_user_subscriptions


def get_student(db: Session, student_id: str) -> tuple[User, StudentProfile | None]:
    reference = StudentProfile.student_id == student_id
    try:
        user_id = UUID(student_id)
    except ValueError:
        user_id = None
    if user_id is not None:
        reference = or_(User.id == user_id, reference)
    row = db.execute(
        select(User, StudentProfile)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.role == "student", reference)
        .order_by((User.id == user_id).desc())
        .limit(1)
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Student not found.")
    return row[0], row[1]


def rentals(db: Session, user_id: UUID):
    return list_rental_orders(db, None, user_id, None, 0)


def subscriptions(db: Session, user_id: UUID) -> dict:
    now = datetime.now(IST)
    history = []
    duration_months = {28: 1, 29: 1, 30: 1, 31: 1, 180: 6, 181: 6, 182: 6,
                       183: 6, 184: 6, 365: 12, 366: 12}
    for subscription in list_user_subscriptions(db, user_id):
        effective_status = subscription.status
        if effective_status == "active":
            if subscription.starts_at > now:
                effective_status = "upcoming"
            elif subscription.ends_at <= now:
                effective_status = "expired"
        history.append(AdminStudentSubscription.model_validate({
            "id": subscription.id,
            "user_id": subscription.user_id,
            "plan_id": subscription.plan_id,
            "plan_name": subscription.plan_name,
            "order_id": subscription.order_id,
            "is_trial": subscription.is_trial,
            "status": subscription.status,
            "starts_at": subscription.starts_at,
            "ends_at": subscription.ends_at,
            "plan": subscription.plan,
            "duration_months": duration_months.get(subscription.plan.duration_days),
            "effective_status": effective_status,
        }))
    payments = db.scalars(
        select(Payment).where(
            Payment.user_id == user_id,
            select(OrderItem.id).where(
                OrderItem.order_id == Payment.order_id, OrderItem.item_type == PLAN_ITEM_TYPE,
            ).exists(),
        ).order_by(Payment.created_at.desc(), Payment.id)
    ).all()
    return {
        "current_plan": next((item for item in history if item.effective_status == "active"), None),
        "history": history,
        "payment_history": payments,
    }


def mock_exams(db: Session, user_id: UUID) -> list[dict]:
    assigned_count = (
        select(func.count()).where(MockExamQuestion.exam_id == MockExam.id)
        .correlate(MockExam).scalar_subquery()
    )
    legacy = db.execute(
        select(
            ExamAttempt, MockExam.title, Subject.name,
            func.coalesce(func.nullif(MockExam.total_questions, 0), assigned_count),
            func.count(ExamAnswer.id).filter(ExamAnswer.is_correct.is_(False), ExamAnswer.selected_option_id.is_not(None)),
        )
        .join(MockExam, MockExam.id == ExamAttempt.exam_id)
        .join(Subject, Subject.id == MockExam.subject_id)
        .outerjoin(ExamAnswer, ExamAnswer.attempt_id == ExamAttempt.id)
        .where(ExamAttempt.student_id == user_id, ExamAttempt.submitted_at.is_not(None))
        .group_by(ExamAttempt.id, MockExam.id, Subject.id)
    )
    results = [
        {
            "attempt_id": attempt.id, "exam_name": title, "subject_name": subject,
            "status": attempt.status, "total_questions": total,
            "correct_answers": attempt.score, "incorrect_answers": incorrect,
            "total_marks": total, "marks_obtained": attempt.score,
            "percentage": attempt.percentage, "exam_date": attempt.submitted_at,
        }
        for attempt, title, subject, total, incorrect in legacy
    ]
    subject_wise = db.execute(
        select(MockExamAttempt, Subject.name, Book.name)
        .join(Subject, Subject.id == MockExamAttempt.subject_id)
        .outerjoin(Book, Book.id == MockExamAttempt.book_id)
        .where(MockExamAttempt.student_id == user_id, MockExamAttempt.submitted_at.is_not(None))
    )
    for attempt, subject, book in subject_wise:
        results.append({
            "attempt_id": attempt.id,
            "exam_name": f"{subject} · {book} Mock Exam" if book else f"{subject} Mock Exam",
            "subject_name": subject, "status": attempt.status,
            "total_questions": attempt.total_questions, "correct_answers": attempt.correct_answers,
            "incorrect_answers": attempt.incorrect_answers, "total_marks": attempt.total_questions,
            "marks_obtained": attempt.correct_answers, "percentage": attempt.percentage,
            "exam_date": attempt.submitted_at,
        })
    return sorted(results, key=lambda item: (item["exam_date"], item["attempt_id"]), reverse=True)


def psychometric_tests(db: Session, user_id: UUID, assessment_type: str | None = None) -> list[dict]:
    rows = list_student_history(db, user_id, assessment_type=assessment_type)
    return [
        {
            "attempt_id": attempt.id, "assessment_id": attempt.assessment_id,
            "assessment_name": title, "assessment_type": assessment_type, "status": attempt.status,
            "completion_status": result.status if result else ("pending" if attempt.status == "submitted" else "in_progress"),
            "started_at": attempt.started_at, "submitted_at": attempt.submitted_at,
            "completed_at": result.updated_at if result and result.status == "completed" else None,
            "result": student_result_view(result, attempt, assessment_type).model_dump(
                exclude={"provider_result_id"},
            ) if result else None,
        }
        for attempt, title, assessment_type, result in rows
    ]


def learning_progress(db: Session, user_id: UUID, exams: list[dict] | None = None) -> dict:
    rows = db.execute(
        select(StudyProgress, Module.title, Book.id, Book.name, Subject.id, Subject.name)
        .join(Module, Module.id == StudyProgress.module_id)
        .join(Book, Book.id == Module.book_id)
        .join(Subject, Subject.id == Book.subject_id)
        .where(StudyProgress.user_id == user_id)
        .order_by(StudyProgress.last_accessed_at.desc(), StudyProgress.id)
    ).all()
    practice_count, last_practice_at = db.execute(
        select(func.count(), func.max(PracticeAnswer.answered_at))
        .where(PracticeAnswer.user_id == user_id)
    ).one()
    books = {book_id: book for _, _, book_id, book, _, _ in rows}
    subjects = {subject_id: subject for _, _, _, _, subject_id, subject in rows}
    performance = subject_performance(db, user_id)
    subjects.update({item["subject_id"]: item["subject_name"] for item in performance})
    return {
        "studied_books": [{"id": key, "name": name} for key, name in books.items()],
        "studied_subjects": [{"id": key, "name": name} for key, name in subjects.items()],
        "module_progress": [
            {
                "module_id": progress.module_id, "module_name": module, "book_id": book_id,
                "subject_id": subject_id, "status": progress.status, "started_at": progress.started_at,
                "completed_at": progress.completed_at, "last_accessed_at": progress.last_accessed_at,
            }
            for progress, module, book_id, _, subject_id, _ in rows
        ],
        "completed_modules": [progress.module_id for progress, *_ in rows if progress.status == "completed"],
        "study_activity": {
            "practice_answers": practice_count, "last_practice_at": last_practice_at,
            "last_module_access_at": rows[0][0].last_accessed_at if rows else None,
        },
        "subject_performance": performance,
        "exam_results": exams if exams is not None else mock_exams(db, user_id),
    }


def mentorship(db: Session, user_id: UUID) -> dict:
    return {"bookings": list_my_bookings(db, user_id, limit=None, offset=0)}


def details(db: Session, student: User, profile: StudentProfile | None) -> dict:
    exams = mock_exams(db, student.id)
    assessments = psychometric_tests(db, student.id)
    histories = {assessment_type: [] for assessment_type in ASSESSMENT_TYPES}
    for item in assessments:
        if item["assessment_type"] in histories:
            histories[item["assessment_type"]].append(item)
    return {
        **AdminStudentResponse.model_validate(student).model_dump(),
        "student_id": profile.student_id if profile else None,
        "profile": profile,
        "rentals": rentals(db, student.id),
        "subscriptions": subscriptions(db, student.id),
        "mock_exams": exams,
        "psychometric_tests": assessments,
        **{f"{assessment_type}_assessment_history": history for assessment_type, history in histories.items()},
        "learning_progress": learning_progress(db, student.id, exams),
        "mentorship": mentorship(db, student.id),
    }
