from datetime import datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.timezone import IST
from app.models.exam_answer import ExamAnswer
from app.models.exam_attempt import ExamAttempt
from app.models.mock_exam import MockExam
from app.models.mock_exam_attempt import MockExamAttempt
from app.models.module import Module
from app.models.practice_answer import PracticeAnswer
from app.models.psychometric_assessment import PsychometricAssessment
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.psychometric_result import PsychometricResult
from app.models.question import Question
from app.models.study_progress import StudyProgress
from app.models.subject import Subject
from app.services.student_dashboard_service import _historical_total_marks


def _between(column, f):
    """Date-range conditions on a timestamp column, using IST calendar days (the app's timezone)."""
    conditions = []
    if f.get("start_date"):
        conditions.append(column >= datetime.combine(f["start_date"], time.min, tzinfo=IST))
    if f.get("end_date"):
        conditions.append(column < datetime.combine(f["end_date"] + timedelta(days=1), time.min, tzinfo=IST))
    return conditions


def _practice_answers(db: Session, student_id, f: dict, *, dated: bool = True):
    """This student's practice answers with their question's subject and chapter, in one query."""
    statement = (
        select(PracticeAnswer.is_correct, Question.subject_id, Question.module_id)
        .join(Question, Question.id == PracticeAnswer.question_id)
        .where(PracticeAnswer.user_id == student_id)
    )
    if dated:
        statement = statement.where(*_between(PracticeAnswer.answered_at, f))
    if f.get("subject_id"):
        statement = statement.where(Question.subject_id == f["subject_id"])
    return db.execute(statement).all()


def _exam_answers(db: Session, student_id, f: dict, *, dated: bool = True):
    """This student's legacy mock exam answers (oldest first), joined to their attempt and question.

    Only this student's rows are read: the database filters them, not Python.
    """
    statement = (
        select(ExamAnswer.is_correct, ExamAnswer.time_taken_seconds, Question.subject_id, Question.module_id)
        .join(ExamAttempt, ExamAttempt.id == ExamAnswer.attempt_id)
        .join(Question, Question.id == ExamAnswer.question_id)
        .where(ExamAttempt.student_id == student_id)
        .order_by(ExamAnswer.answered_at, ExamAnswer.id)
    )
    if dated:
        statement = statement.where(*_between(ExamAnswer.answered_at, f))
    if f.get("subject_id"):
        statement = statement.where(Question.subject_id == f["subject_id"])
    return db.execute(statement).all()


def _subject_names(db: Session, subject_ids) -> dict:
    ids = set(subject_ids)
    return dict(db.execute(select(Subject.id, Subject.name).where(Subject.id.in_(ids))).all()) if ids else {}


def overview(db: Session, student_id, f: dict) -> dict:
    practice = _practice_answers(db, student_id, f)
    overall = round(100 * sum(a.is_correct for a in practice) / len(practice), 2) if practice else 0

    exam_answers = _exam_answers(db, student_id, f)
    timed = [a.time_taken_seconds for a in exam_answers if a.time_taken_seconds]
    # The most recent answer's time (answers are ordered oldest first).
    average_time = timed[-1] if timed else 0

    legacy = list(db.scalars(
        select(ExamAttempt).where(ExamAttempt.student_id == student_id)
    ))
    subject_mock = list(db.scalars(
        select(MockExamAttempt).where(MockExamAttempt.student_id == student_id)
    ))
    durations = sum(
        int((a.submitted_at - a.started_at).total_seconds() / 60)
        for a in legacy if a.submitted_at
    )
    durations += sum(
        int((a.time_taken_seconds or 0) / 60)
        for a in subject_mock
    )
    practice_hours = round(durations / 60, 2)

    completed = list(db.scalars(
        select(StudyProgress).where(
            StudyProgress.user_id == student_id,
            StudyProgress.status == "completed",
        )
    ))
    completed = [p for p in completed if not f["start_date"] or (p.completed_at and p.completed_at.date() >= f["start_date"])]
    completed = [p for p in completed if not f["end_date"] or (p.completed_at and p.completed_at.date() <= f["end_date"])]

    # Subject accuracy over practice and legacy exam answers: the weakest subjects first.
    subject_stats: dict = {}
    for answer in [*practice, *exam_answers]:
        stats = subject_stats.setdefault(answer.subject_id, [0, 0])
        stats[0] += bool(answer.is_correct)
        stats[1] += 1
    names = _subject_names(db, subject_stats)
    weak = [
        {"subject_id": str(subject_id), "subject_name": names.get(subject_id, ""),
         "accuracy": round(100 * correct / total, 2)}
        for subject_id, (correct, total) in subject_stats.items()
        if total
    ]
    weak.sort(key=lambda x: x["accuracy"])

    return {
        "overall_proficiency": overall,
        "average_time_per_question_seconds": average_time,
        "total_practice_hours": practice_hours,
        "completed_modules": len(completed),
        "critical_weak_points": weak[:5],
        "performance_trends": [
            {
                "period": row["subject_name"],
                "accuracy": row["accuracy"],
            } for row in weak
        ],
    }


def score_progression(db: Session, student_id, f: dict, limit: int, offset: int) -> dict:
    items = []
    def in_range(moment) -> bool:
        day = moment.astimezone(IST).date() if moment else None
        return day is not None and (not f.get("start_date") or day >= f["start_date"]) and (
            not f.get("end_date") or day <= f["end_date"]
        )

    legacy = []
    if not f["exam_type"] or f["exam_type"] in ("legacy", "mock"):
        legacy = db.execute(
            select(ExamAttempt, MockExam)
            .join(MockExam, MockExam.id == ExamAttempt.exam_id)
            .where(ExamAttempt.student_id == student_id, ExamAttempt.status == "completed")
            .where(*([MockExam.subject_id == f["subject_id"]] if f.get("subject_id") else []))
            .order_by(ExamAttempt.submitted_at.desc())
        ).all()
    for attempt, exam in legacy:
        if not in_range(attempt.submitted_at or attempt.started_at):
            continue
        items.append({
            "attempt_id": attempt.id,
            "assessment_name": exam.title,
            "attempt_date": attempt.submitted_at or attempt.started_at,
            "obtained_score": attempt.score or 0,
            # Attempts saved before total marks were stored: recover the total from score and percentage.
            "total_marks": attempt.total_marks or _historical_total_marks(attempt.score, attempt.percentage) or 0,
            "score_percentage": float(attempt.percentage or 0),
            "assessment_type": "legacy",
            "exam_type": "legacy",
            "recent_performance_history": [],
        })
    mocks = []
    if not f["exam_type"] or f["exam_type"] in ("subject", "mock"):
        mocks = list(db.scalars(
            select(MockExamAttempt)
            .where(MockExamAttempt.student_id == student_id, MockExamAttempt.status.in_(("submitted", "expired")))
            .where(*([MockExamAttempt.subject_id == f["subject_id"]] if f.get("subject_id") else []))
            .order_by(MockExamAttempt.submitted_at.desc())
        ))
    mock_subjects = _subject_names(db, (attempt.subject_id for attempt in mocks))
    for attempt in mocks:
        if not in_range(attempt.submitted_at or attempt.started_at):
            continue
        items.append({
            "attempt_id": attempt.id,
            "assessment_name": mock_subjects.get(attempt.subject_id, "Subject Mock Exam"),
            "attempt_date": attempt.submitted_at or attempt.started_at,
            "obtained_score": attempt.correct_answers or 0,
            "total_marks": attempt.total_questions,
            "score_percentage": float(attempt.percentage or 0),
            "assessment_type": "mock_exam",
            "exam_type": "subject",
            "recent_performance_history": [],
        })
    # Psychometric attempts have no subject and are not mock exams: a subject or exam-type filter skips them.
    psychs = []
    if (
        not f.get("subject_id")
        and (not f["exam_type"] or f["exam_type"] == "assessment")
        and (not f["assessment_type"] or f["assessment_type"] in ("psychometric", "assessment"))
    ):
        psychs = list(db.scalars(
            select(PsychometricAttempt)
            .where(PsychometricAttempt.student_id == student_id, PsychometricAttempt.status == "submitted")
            .order_by(PsychometricAttempt.submitted_at.desc())
        ))
    for attempt in psychs:
        if not in_range(attempt.submitted_at or attempt.started_at):
            continue
        result = db.scalar(select(PsychometricResult).where(PsychometricResult.attempt_id == attempt.id))
        assessment = db.get(PsychometricAssessment, attempt.assessment_id)
        pct = 100 * float(result.score or 0) / float(result.max_score or 1) if result and result.max_score else 0
        items.append({
            "attempt_id": attempt.id,
            "assessment_name": assessment.title if assessment else "Psychometric Assessment",
            "attempt_date": attempt.submitted_at or attempt.started_at,
            "obtained_score": float(result.score or 0) if result else 0,
            "total_marks": float(result.max_score or 0) if result else 0,
            "score_percentage": round(pct, 2),
            "assessment_type": "psychometric",
            "exam_type": "assessment",
            "recent_performance_history": [],
        })
    items.sort(key=lambda row: row["attempt_date"] or datetime.min, reverse=True)
    total = len(items)
    return {"total": total, "items": items[offset:offset + limit], "limit": limit, "offset": offset}


def skill_blueprint(db: Session, student_id, f: dict) -> dict:
    totals: dict = {}
    # Every practice and legacy exam answer of this student (the subject filter applies to both).
    for answer in [
        *_practice_answers(db, student_id, f, dated=False), *_exam_answers(db, student_id, f, dated=False),
    ]:
        stats = totals.setdefault(answer.subject_id, [0, 0])
        stats[0] += bool(answer.is_correct)
        stats[1] += 1
    names = _subject_names(db, totals)
    subjects = {sid: [names.get(sid, ""), correct, total] for sid, (correct, total) in totals.items()}
    rows = [
        {"subject_id": sid, "subject_name": name, "proficiency": round(100 * correct / total, 2)}
        for sid, (name, correct, total) in subjects.items() if total
    ]
    if not rows:
        return {"subjects": [], "highest_proficiency": None, "lowest_proficiency": None}
    highest = max(rows, key=lambda r: r["proficiency"])
    lowest = min(rows, key=lambda r: r["proficiency"])
    return {"subjects": rows, "highest_proficiency": highest, "lowest_proficiency": lowest}


def mission_readiness(db: Session, student_id) -> dict:
    practice = list(db.scalars(select(PracticeAnswer).where(PracticeAnswer.user_id == student_id)))
    practice_accuracy = round(100 * sum(a.is_correct for a in practice) / len(practice), 2) if practice else 0
    mock_count = len(list(db.scalars(select(MockExamAttempt).where(MockExamAttempt.student_id == student_id, MockExamAttempt.status.in_(("submitted", "expired"))))))
    completed_modules = len(list(db.scalars(select(StudyProgress).where(StudyProgress.user_id == student_id, StudyProgress.status == "completed"))))
    criteria = [
        {"key": "overall_proficiency", "target": settings.ANALYTICS_PROFICIENCY_TARGET,
         "actual": practice_accuracy, "status": "pass" if practice_accuracy >= settings.ANALYTICS_PROFICIENCY_TARGET else "warning"},
        {"key": "completed_mock_exams", "target": settings.ANALYTICS_COMPLETED_MOCK_EXAM_TARGET,
         "actual": mock_count, "status": "pass" if mock_count >= settings.ANALYTICS_COMPLETED_MOCK_EXAM_TARGET else "warning"},
        {"key": "practice_accuracy", "target": settings.ANALYTICS_PRACTICE_ACCURACY_TARGET,
         "actual": practice_accuracy, "status": "pass" if practice_accuracy >= settings.ANALYTICS_PRACTICE_ACCURACY_TARGET else "warning"},
        {"key": "completed_modules", "target": 1,
         "actual": completed_modules, "status": "pass" if completed_modules >= 1 else "warning"},
    ]
    return {"standard": "internal", "criteria": criteria}


def error_taxonomy(db: Session, student_id, f: dict) -> list[dict]:
    # Legacy MCQ answers and practice answers provide topic-level diagnostic history.
    counts: dict = {}
    for answer in [*_practice_answers(db, student_id, f), *_exam_answers(db, student_id, f)]:
        if answer.module_id:
            stats = counts.setdefault(answer.module_id, [0, 0])
            stats[0] += 1
            stats[1] += not bool(answer.is_correct)
    titles = dict(db.execute(select(Module.id, Module.title).where(Module.id.in_(set(counts)))).all()) if counts else {}
    modules = {mid: [titles[mid], attempts, incorrect] for mid, (attempts, incorrect) in counts.items() if mid in titles}
    return [
        {
            "topic_name": name,
            "attempt_count": attempts,
            "incorrect_answer_count": incorrect,
            "error_volume": incorrect,
            "current_accuracy": round(100 * (attempts - incorrect) / attempts, 2),
            "trend": "declining" if incorrect / attempts >= 0.25 else "stable",
            "diagnostic_reference": str(module_id),
        }
        for module_id, (name, attempts, incorrect) in modules.items()
    ]


def filters(db: Session, student_id, assessment_type: str | None) -> dict:
    subjects = list(db.scalars(select(Subject).where(Subject.is_active.is_(True)).order_by(Subject.name)))
    return {
        "subjects": [{"id": s.id, "name": s.name} for s in subjects],
        "assessment_types": ["practice", "legacy", "subject_mock", "psychometric"],
        "exam_types": ["legacy", "subject"],
        "date_range": {"start_date": None, "end_date": None},
    }


def export(db: Session, student_id, f: dict) -> dict:
    return {
        "overview": overview(db, student_id, f),
        "score_progression": score_progression(db, student_id, f, 200, 0),
        "skill_blueprint": skill_blueprint(db, student_id, f),
        "mission_readiness": mission_readiness(db, student_id),
        "error_taxonomy": error_taxonomy(db, student_id, f),
    }
