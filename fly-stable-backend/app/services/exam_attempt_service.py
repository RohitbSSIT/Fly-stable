from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.exam_answer import ExamAnswer
from app.models.exam_attempt import ExamAttempt
from app.models.mock_exam import MockExam
from app.models.mock_exam_question import MockExamQuestion
from app.models.question import Question
from app.models.question_option import QuestionOption
from app.models.subject import Subject
from app.models.user import User
from app.schemas.exam_attempt import ExamAnswerCreate, ExamAttemptSubmit
from app.services.entitlement_service import ensure_access

# Allowance for network delay on the final save/submit after the timer ends.
DEADLINE_GRACE = timedelta(seconds=30)


class ExamAttemptServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _get_owned_attempt(
    attempt_id: UUID, student_id: UUID, db: Session, *, lock: bool = False
) -> ExamAttempt:
    statement = select(ExamAttempt).where(
        ExamAttempt.id == attempt_id,
        ExamAttempt.student_id == student_id,
    )
    # Locking serializes saves/submits of one attempt so it cannot be scored twice.
    attempt = db.scalar(statement.with_for_update() if lock else statement)
    if attempt is None:
        raise ExamAttemptServiceError(404, "Exam attempt not found.")
    return attempt


def _is_past_deadline(attempt: ExamAttempt) -> bool:
    return datetime.now(IST) > attempt.expires_at + DEADLINE_GRACE


def _close_if_expired(attempt: ExamAttempt, db: Session) -> bool:
    """Score an unfinished attempt whose time is up from its saved answers. Needs a row lock."""
    if attempt.status != "in_progress" or not _is_past_deadline(attempt):
        return False
    try:
        _score_attempt(attempt, db.get(MockExam, attempt.exam_id), db)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise ExamAttemptServiceError(500, "Could not close the expired exam attempt.") from exc
    return True


def close_expired_attempts(student_id: UUID, db: Session) -> None:
    """Score the student's attempts whose time ran out without a submit, so lists show results."""
    try:
        expired = db.scalars(
            select(ExamAttempt)
            .where(
                ExamAttempt.student_id == student_id,
                ExamAttempt.status == "in_progress",
                ExamAttempt.expires_at < datetime.now(IST) - DEADLINE_GRACE,
            )
            # Attempts locked by a concurrent save/submit are closed by that request.
            .with_for_update(skip_locked=True)
        ).all()
        for attempt in expired:
            _score_attempt(attempt, db.get(MockExam, attempt.exam_id), db)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise ExamAttemptServiceError(500, "Could not close the expired exam attempts.") from exc


def _in_progress_attempt(exam_id: UUID, student_id: UUID, db: Session) -> ExamAttempt | None:
    return db.scalar(
        select(ExamAttempt)
        .where(
            ExamAttempt.exam_id == exam_id,
            ExamAttempt.student_id == student_id,
            ExamAttempt.status == "in_progress",
        )
        .with_for_update()
    )


def start_exam_attempt(exam_id: UUID, user: User, db: Session) -> ExamAttempt:
    """Resume the student's unfinished attempt, or start a new timed attempt."""
    exam = db.get(MockExam, exam_id)
    subject = db.get(Subject, exam.subject_id) if exam is not None else None
    if exam is None or not exam.is_published or not subject.is_active:
        raise ExamAttemptServiceError(404, "Mock exam not found.")
    ensure_access(
        db,
        user,
        is_free=exam.is_free,
        items=[("mock_exam", exam.id), ("subject", subject.id)],
    )

    existing_attempt = _in_progress_attempt(exam_id, user.id, db)
    if existing_attempt is not None and not _close_if_expired(existing_attempt, db):
        db.commit()  # release the row lock
        return existing_attempt
    if not _exam_assignment_ids(exam_id, db):
        raise ExamAttemptServiceError(409, "This mock exam has no questions yet.")

    now = datetime.now(IST)
    attempt = ExamAttempt(
        exam_id=exam_id,
        student_id=user.id,
        status="in_progress",
        started_at=now,
        expires_at=now + timedelta(minutes=exam.duration_minutes),
    )
    try:
        db.add(attempt)
        db.commit()
    except IntegrityError:
        # A parallel request started the attempt first; resume that one.
        db.rollback()
        attempt = _in_progress_attempt(exam_id, user.id, db)
        if attempt is None:
            raise ExamAttemptServiceError(409, "Could not start the exam attempt; try again.")
        db.commit()
        return attempt
    except SQLAlchemyError as exc:
        db.rollback()
        raise ExamAttemptServiceError(
            500, "Could not start the exam attempt."
        ) from exc
    db.refresh(attempt)
    return attempt


def list_my_exam_attempts(
    student_id: UUID, db: Session, limit: int | None = None, offset: int = 0
) -> list[ExamAttempt]:
    close_expired_attempts(student_id, db)
    statement = (
        select(ExamAttempt)
        .where(ExamAttempt.student_id == student_id)
        .order_by(ExamAttempt.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError as exc:
        raise ExamAttemptServiceError(
            500, "Could not retrieve exam attempts."
        ) from exc


def get_my_exam_attempt(
    attempt_id: UUID, student_id: UUID, db: Session
) -> ExamAttempt:
    attempt = _get_owned_attempt(attempt_id, student_id, db, lock=True)
    if not _close_if_expired(attempt, db):
        db.commit()  # release the row lock
    return attempt


def _exam_assignment_ids(exam_id: UUID, db: Session) -> set[UUID]:
    return set(
        db.scalars(
            select(MockExamQuestion.question_id).where(
                MockExamQuestion.exam_id == exam_id
            )
        ).all()
    )


def _validate_answer_options(
    exam_id: UUID,
    answers: dict[UUID, UUID],
    db: Session,
) -> dict[UUID, bool]:
    assigned_question_ids = _exam_assignment_ids(exam_id, db)
    if any(question_id not in assigned_question_ids for question_id in answers):
        raise ExamAttemptServiceError(
            422, "Answers must reference questions assigned to this mock exam."
        )
    if not answers:
        return {}
    options = list(
        db.scalars(
            select(QuestionOption).where(
                QuestionOption.id.in_(set(answers.values())),
                QuestionOption.question_id.in_(set(answers.keys())),
            )
        ).all()
    )
    options_by_pair = {
        (option.question_id, option.id): option for option in options
    }
    if any(
        (question_id, option_id) not in options_by_pair
        for question_id, option_id in answers.items()
    ):
        raise ExamAttemptServiceError(
            422, "Selected options must belong to their assigned questions."
        )
    return {
        question_id: options_by_pair[(question_id, option_id)].is_correct
        for question_id, option_id in answers.items()
    }


def _upsert_answers(
    attempt_id: UUID,
    answers: dict[UUID, UUID],
    correctness: dict[UUID, bool],
    db: Session,
) -> list[ExamAnswer]:
    saved_answers = []
    for question_id, option_id in answers.items():
        answer = db.scalar(
            select(ExamAnswer).where(
                ExamAnswer.attempt_id == attempt_id,
                ExamAnswer.question_id == question_id,
            )
        )
        if answer is None:
            answer = ExamAnswer(
                attempt_id=attempt_id,
                question_id=question_id,
            )
            db.add(answer)
        answer.selected_option_id = option_id
        answer.is_correct = correctness[question_id]
        answer.answered_at = datetime.now(IST)
        saved_answers.append(answer)
    return saved_answers


def save_exam_answers(
    attempt_id: UUID,
    student_id: UUID,
    answers: list[ExamAnswerCreate],
    db: Session,
) -> list[ExamAnswer]:
    attempt = _get_owned_attempt(attempt_id, student_id, db, lock=True)
    if _close_if_expired(attempt, db):
        raise ExamAttemptServiceError(409, "Time is up; the exam was submitted with your saved answers.")
    if attempt.status != "in_progress":
        raise ExamAttemptServiceError(
            409, "Answers cannot be changed after the exam is submitted."
        )
    answer_map = {answer.question_id: answer.selected_option_id for answer in answers}
    try:
        correctness = _validate_answer_options(attempt.exam_id, answer_map, db)
        saved_answers = _upsert_answers(
            attempt_id, answer_map, correctness, db
        )
        db.commit()
        for answer in saved_answers:
            db.refresh(answer)
        return saved_answers
    except ExamAttemptServiceError:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise ExamAttemptServiceError(500, "Could not save exam answers.") from exc


def get_exam_answers(
    attempt_id: UUID, student_id: UUID, db: Session
) -> list[ExamAnswer]:
    _get_owned_attempt(attempt_id, student_id, db)
    try:
        return list(
            db.scalars(
                select(ExamAnswer).where(ExamAnswer.attempt_id == attempt_id)
            ).all()
        )
    except SQLAlchemyError as exc:
        raise ExamAttemptServiceError(500, "Could not retrieve exam answers.") from exc


def _score_attempt(attempt: ExamAttempt, exam: MockExam, db: Session) -> None:
    """Score every saved answer against the current answer key and complete the attempt."""
    answers = list(db.scalars(select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id)))
    # Score from the current correct options, so later answer-key fixes are respected.
    correct_option_ids = set(
        db.scalars(
            select(QuestionOption.id).where(
                QuestionOption.id.in_([answer.selected_option_id for answer in answers]),
                QuestionOption.is_correct.is_(True),
            )
        )
    ) if answers else set()
    for answer in answers:
        answer.is_correct = answer.selected_option_id in correct_option_ids
    correct_count = sum(answer.is_correct for answer in answers)

    assigned_count = db.scalar(
        select(func.count())
        .select_from(MockExamQuestion)
        .where(MockExamQuestion.exam_id == attempt.exam_id)
    )
    denominator = exam.total_questions if exam.total_questions > 0 else assigned_count
    percentage = (
        (Decimal(correct_count) * 100 / denominator).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if denominator
        else Decimal("0.00")
    )
    attempt.score = correct_count
    attempt.total_marks = denominator
    attempt.percentage = percentage
    attempt.is_passed = percentage >= exam.passing_percentage
    attempt.submitted_at = min(datetime.now(IST), attempt.expires_at + DEADLINE_GRACE)
    attempt.status = "completed"


def submit_exam_attempt(
    attempt_id: UUID,
    student_id: UUID,
    payload: ExamAttemptSubmit,
    db: Session,
) -> ExamAttempt:
    """Save answers sent with the submission (if still in time), then score every saved answer."""
    attempt = _get_owned_attempt(attempt_id, student_id, db, lock=True)
    if attempt.status != "in_progress":
        raise ExamAttemptServiceError(
            409, "This exam attempt has already been submitted."
        )
    exam = db.get(MockExam, attempt.exam_id)
    if exam is None:
        raise ExamAttemptServiceError(404, "Mock exam not found.")

    try:
        # Answers sent after the deadline are ignored; only answers saved in time count.
        if not _is_past_deadline(attempt):
            correctness = _validate_answer_options(attempt.exam_id, payload.answers, db)
            _upsert_answers(attempt_id, payload.answers, correctness, db)
            db.flush()
        _score_attempt(attempt, exam, db)
        db.commit()
        db.refresh(attempt)
        return attempt
    except ExamAttemptServiceError:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise ExamAttemptServiceError(
            500, "Could not submit the exam attempt."
        ) from exc


def get_attempt_questions(
    attempt_id: UUID, student_id: UUID, db: Session
) -> list[dict]:
    """The exam paper for an attempt; correct answers and explanations only once it is completed."""
    attempt = _get_owned_attempt(attempt_id, student_id, db, lock=True)
    if not _close_if_expired(attempt, db):
        db.commit()  # release the row lock
    reveal = attempt.status == "completed"

    rows = db.execute(
        select(MockExamQuestion.question_order, Question)
        .join(Question, Question.id == MockExamQuestion.question_id)
        .where(MockExamQuestion.exam_id == attempt.exam_id)
        .order_by(MockExamQuestion.question_order, Question.id)
    ).all()
    question_ids = [question.id for _, question in rows]
    options_by_question: dict[UUID, list[QuestionOption]] = {}
    if question_ids:
        for option in db.scalars(
            select(QuestionOption)
            .where(QuestionOption.question_id.in_(question_ids))
            .order_by(QuestionOption.display_order, QuestionOption.option_key)
        ):
            options_by_question.setdefault(option.question_id, []).append(option)
    answers = {
        answer.question_id: answer
        for answer in db.scalars(select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id))
    }

    paper = []
    for order, question in rows:
        options = options_by_question.get(question.id, [])
        answer = answers.get(question.id)
        item = {
            "question_id": question.id,
            "question_order": order,
            "question_text": question.question_text,
            "options": options,
            "selected_option_id": answer.selected_option_id if answer else None,
        }
        if reveal:
            item["correct_option_id"] = next((o.id for o in options if o.is_correct), None)
            item["is_correct"] = bool(answer and answer.is_correct)
            item["explanation"] = question.explanation
        paper.append(item)
    return paper
