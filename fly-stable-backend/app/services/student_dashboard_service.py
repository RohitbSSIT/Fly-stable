from collections import Counter
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Date, and_, case, cast, func, literal, select, union_all
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models import (
    Book,
    ExamAnswer,
    ExamAttempt,
    ExamSchedule,
    MockExam,
    MockExamAttempt,
    MockExamQuestion,
    Module,
    PracticeAnswer,
    Question,
    StudentProfile,
    StudyProgress,
    Subject,
    Subscription,
    User,
)
from app.services import exam_attempt_service, subject_mock_exam_service
from app.services.subscription_service import active_subscription_filter


# The original legacy scorer wrote "submitted" before "completed" became canonical.
FINISHED_LEGACY_STATUSES = ("completed", "submitted")


def _percentage(numerator: int, denominator: int) -> float | None:
    return round(100 * numerator / denominator, 2) if denominator else None


def syllabus_progress(db: Session, student_id: UUID) -> list[dict]:
    rows = db.execute(
        select(Subject, func.count(Module.id), func.count(StudyProgress.id))
        .outerjoin(Book, and_(Book.subject_id == Subject.id, Book.is_active.is_(True)))
        .outerjoin(Module, and_(Module.book_id == Book.id, Module.is_published.is_(True)))
        .outerjoin(
            StudyProgress,
            and_(
                StudyProgress.module_id == Module.id,
                StudyProgress.user_id == student_id,
                StudyProgress.status == "completed",
            ),
        )
        .where(Subject.is_active.is_(True))
        .group_by(Subject.id)
        .order_by(Subject.name, Subject.id)
    )
    return [
        {
            "subject": subject,
            "total_chapters": total,
            "completed_chapters": completed,
            "remaining_chapters": total - completed,
            "progress_percentage": _percentage(completed, total) or 0,
        }
        for subject, total, completed in rows
    ]


def continue_learning(db: Session, student_id: UUID) -> dict | None:
    row = db.execute(
        select(StudyProgress, Module, Book, Subject)
        .join(Module, Module.id == StudyProgress.module_id)
        .join(Book, Book.id == Module.book_id)
        .join(Subject, Subject.id == Book.subject_id)
        .where(
            StudyProgress.user_id == student_id,
            Module.is_published.is_(True),
            Book.is_active.is_(True),
            Subject.is_active.is_(True),
        )
        .order_by(StudyProgress.last_accessed_at.desc(), StudyProgress.id)
        .limit(1)
    ).first()
    if row is None:
        return None
    progress, chapter, book, subject = row
    completed = progress.status == "completed"
    return {
        "subject": subject,
        "book_id": book.id,
        "book_name": book.name,
        "chapter_id": chapter.id,
        "chapter_title": chapter.title,
        "last_accessed_at": progress.last_accessed_at,
        "status": progress.status,
        "progress_percentage": 100 if completed else 0,
        "is_completed": completed,
    }


def _close_expired_exams(db: Session, student_id: UUID) -> None:
    exam_attempt_service.close_expired_attempts(student_id, db)
    subject_mock_exam_service.close_expired_attempts(db, student_id)


def _finished_legacy_exams(student_id: UUID):
    return (
        ExamAttempt.student_id == student_id,
        ExamAttempt.status.in_(FINISHED_LEGACY_STATUSES),
        ExamAttempt.submitted_at.is_not(None),
    )


def _finished_subject_exams(student_id: UUID):
    return (
        MockExamAttempt.student_id == student_id,
        MockExamAttempt.status.in_(("submitted", "expired")),
        MockExamAttempt.submitted_at.is_not(None),
    )


def overview(db: Session, student: User) -> dict:
    _close_expired_exams(db, student.id)
    profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == student.id))
    subscription = db.scalar(
        select(Subscription)
        .where(Subscription.user_id == student.id, *active_subscription_filter())
        .order_by(Subscription.starts_at.desc(), Subscription.id)
        .limit(1)
    )
    syllabus = syllabus_progress(db, student.id)
    practice_count, practice_correct = db.execute(
        select(
            func.count(PracticeAnswer.id),
            func.count(PracticeAnswer.id).filter(PracticeAnswer.is_correct.is_(True)),
        ).where(PracticeAnswer.user_id == student.id)
    ).one()
    exams = union_all(
        select(ExamAttempt.percentage).where(*_finished_legacy_exams(student.id)),
        select(MockExamAttempt.percentage).where(*_finished_subject_exams(student.id)),
    ).subquery()
    exams_taken, best_score = db.execute(
        select(func.count(), func.max(exams.c.percentage)).select_from(exams)
    ).one()
    return {
        "student": {
            "id": student.id,
            "name": student.name,
            "student_id": profile.student_id if profile else None,
            "profile_photo": profile.profile_photo if profile else None,
            "aviation_goal": profile.aviation_goal if profile else None,
        },
        "current_subscription": subscription,
        "chapters_completed": sum(item["completed_chapters"] for item in syllabus),
        "total_chapters": sum(item["total_chapters"] for item in syllabus),
        "practice_accuracy": _percentage(practice_correct, practice_count),
        "mock_exams_taken": exams_taken,
        "best_exam_score": best_score,
    }


def _legacy_answer_totals(student_id: UUID, attempt_ids: list[UUID] | None = None):
    # The legacy answer table predates a uniqueness constraint on (attempt, question).
    statement = (
        select(
            ExamAnswer.attempt_id,
            ExamAnswer.is_correct,
            ExamAnswer.selected_option_id,
            func.row_number().over(
                partition_by=(ExamAnswer.attempt_id, ExamAnswer.question_id),
                order_by=(ExamAnswer.answered_at.desc().nulls_last(), ExamAnswer.id.desc()),
            ).label("answer_rank"),
        )
        .join(ExamAttempt, ExamAttempt.id == ExamAnswer.attempt_id)
        .where(*_finished_legacy_exams(student_id))
    )
    if attempt_ids is not None:
        statement = statement.where(ExamAnswer.attempt_id.in_(attempt_ids))
    answers = statement.subquery()
    return (
        select(
            answers.c.attempt_id,
            func.count().filter(answers.c.is_correct.is_(True)).label("correct"),
            func.count().filter(answers.c.is_correct.is_(False)).label("incorrect"),
        )
        .where(answers.c.answer_rank == 1, answers.c.selected_option_id.is_not(None))
        .group_by(answers.c.attempt_id)
    )


def _historical_total_marks(score: int | None, percentage: Decimal | None) -> int | None:
    if score is None or score <= 0 or percentage is None or percentage <= 0:
        return None
    # Legacy scoring rounds half up to two decimals. Recover the denominator only if
    # exactly one integer produces the stored percentage within that rounding interval.
    percentage_units = int(percentage * 100)
    scaled_score = score * 20_000
    lower = scaled_score // (2 * percentage_units + 1) + 1
    upper = scaled_score // (2 * percentage_units - 1)
    return lower if lower == upper else None


def recent_mock_exams(db: Session, student_id: UUID, limit: int, offset: int) -> list[dict]:
    _close_expired_exams(db, student_id)
    assigned_count = (
        select(func.count()).where(MockExamQuestion.exam_id == MockExam.id)
        .correlate(MockExam).scalar_subquery()
    )
    attempts = union_all(
        select(
            literal("legacy").label("source"),
            MockExam.title.label("exam_name"),
            ExamAttempt.id.label("attempt_id"),
            ExamAttempt.started_at.label("attempt_date"),
            ExamAttempt.score.label("obtained_marks"),
            case(
                (ExamAttempt.status.in_(FINISHED_LEGACY_STATUSES), ExamAttempt.total_marks),
                else_=func.coalesce(func.nullif(MockExam.total_questions, 0), assigned_count),
            ).label("total_marks"),
            ExamAttempt.percentage.label("score_percentage"),
            ExamAttempt.status.label("status"),
            literal(None).label("correct"),
            literal(None).label("incorrect"),
        ).join(MockExam, MockExam.id == ExamAttempt.exam_id).where(ExamAttempt.student_id == student_id),
        select(
            literal("subject"),
            case(
                (Book.id.is_not(None), Subject.name + literal(" · ") + Book.name),
                else_=Subject.name,
            ) + literal(" Mock Exam"),
            MockExamAttempt.id,
            MockExamAttempt.started_at,
            MockExamAttempt.correct_answers,
            MockExamAttempt.total_questions,
            MockExamAttempt.percentage,
            MockExamAttempt.status,
            MockExamAttempt.correct_answers,
            MockExamAttempt.incorrect_answers,
        )
        .join(Subject, Subject.id == MockExamAttempt.subject_id)
        .outerjoin(Book, Book.id == MockExamAttempt.book_id)
        .where(MockExamAttempt.student_id == student_id),
    ).subquery()
    rows = db.execute(
        select(attempts)
        .order_by(attempts.c.attempt_date.desc(), attempts.c.source, attempts.c.attempt_id)
        .limit(limit)
        .offset(offset)
    ).mappings().all()
    legacy_ids = [
        row["attempt_id"]
        for row in rows
        if row["source"] == "legacy" and row["status"] in FINISHED_LEGACY_STATUSES
    ]
    legacy_totals = {
        attempt_id: (correct, incorrect)
        for attempt_id, correct, incorrect in db.execute(_legacy_answer_totals(student_id, legacy_ids))
    } if legacy_ids else {}
    results = []
    for row in rows:
        total_marks = row["total_marks"]
        if total_marks is None and row["source"] == "legacy":
            total_marks = _historical_total_marks(row["obtained_marks"], row["score_percentage"])
        correct, incorrect = legacy_totals.get(
            row["attempt_id"], (0, 0)
        ) if row["source"] == "legacy" else (row["correct"] or 0, row["incorrect"] or 0)
        results.append({
            **row,
            "total_marks": total_marks,
            "accuracy": _percentage(correct, correct + incorrect),
            "is_completed": row["status"] in {"completed", "submitted", "expired"},
        })
    return results


def upcoming_exams(db: Session, limit: int, offset: int) -> list[dict]:
    rows = db.execute(
        select(ExamSchedule, Subject)
        .join(Subject, Subject.id == ExamSchedule.subject_id)
        .where(ExamSchedule.status == "scheduled", ExamSchedule.scheduled_at >= datetime.now(IST))
        .order_by(ExamSchedule.scheduled_at, ExamSchedule.id)
        .limit(limit)
        .offset(offset)
    )
    results = []
    for exam, subject in rows:
        scheduled_at = exam.scheduled_at.astimezone(IST)
        results.append({
            "id": exam.id,
            "exam_name": exam.name,
            "subject": subject,
            "scheduled_at": scheduled_at,
            "scheduled_date": scheduled_at.date(),
            "scheduled_time": scheduled_at.time(),
            "status": exam.status,
        })
    return results


def _answer_totals(correct: int, incorrect: int) -> dict:
    return {
        "mcqs_attempted": correct + incorrect,
        "correct_answers": correct,
        "incorrect_answers": incorrect,
        "accuracy": _percentage(correct, correct + incorrect),
    }


def performance(db: Session, student_id: UUID) -> dict:
    _close_expired_exams(db, student_id)
    legacy = _legacy_answer_totals(student_id).subquery()
    activity = union_all(
        select(
            Question.subject_id.label("subject_id"),
            PracticeAnswer.answered_at.label("activity_at"),
            case((PracticeAnswer.is_correct.is_(True), 1), else_=0).label("correct"),
            case((PracticeAnswer.is_correct.is_(False), 1), else_=0).label("incorrect"),
        )
        .join(Question, Question.id == PracticeAnswer.question_id)
        .where(PracticeAnswer.user_id == student_id),
        select(MockExam.subject_id, ExamAttempt.submitted_at, legacy.c.correct, legacy.c.incorrect)
        .join(ExamAttempt, ExamAttempt.id == legacy.c.attempt_id)
        .join(MockExam, MockExam.id == ExamAttempt.exam_id),
        select(
            MockExamAttempt.subject_id, MockExamAttempt.submitted_at,
            func.coalesce(MockExamAttempt.correct_answers, 0),
            func.coalesce(MockExamAttempt.incorrect_answers, 0),
        ).where(*_finished_subject_exams(student_id)),
    ).subquery()
    day = cast(func.timezone(IST.key, activity.c.activity_at), Date).label("activity_date")
    rows = db.execute(
        select(Subject.id, Subject.name, day, func.sum(activity.c.correct), func.sum(activity.c.incorrect))
        .join(Subject, Subject.id == activity.c.subject_id)
        .group_by(Subject.id, "activity_date")
    )
    correct_by_subject, incorrect_by_subject = Counter(), Counter()
    correct_by_date, incorrect_by_date = Counter(), Counter()
    subject_names = {}
    for subject_id, subject_name, date, correct, incorrect in rows:
        if correct + incorrect == 0:
            continue
        subject_names[subject_id] = subject_name
        correct_by_subject[subject_id] += correct
        incorrect_by_subject[subject_id] += incorrect
        correct_by_date[date] += correct
        incorrect_by_date[date] += incorrect
    subjects = [
        {
            "subject_id": subject_id,
            "subject_name": subject_names[subject_id],
            **_answer_totals(correct_by_subject[subject_id], incorrect_by_subject[subject_id]),
        }
        for subject_id in sorted(subject_names, key=lambda id_: (subject_names[id_].casefold(), id_))
    ]
    totals = _answer_totals(sum(correct_by_subject.values()), sum(incorrect_by_subject.values()))
    return {
        **totals,
        "overall_accuracy": totals["accuracy"],
        "subjects": subjects,
        "strongest_subject": max(subjects, key=lambda item: item["accuracy"], default=None),
        "weak_subjects": sorted(
            (item for item in subjects if item["accuracy"] < 70), key=lambda item: item["accuracy"]
        ),
        "history": [
            {"date": date, **_answer_totals(correct_by_date[date], incorrect_by_date[date])}
            for date in sorted(correct_by_date, reverse=True)
        ],
    }
