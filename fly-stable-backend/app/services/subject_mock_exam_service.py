"""Subject-wise mock exams.

Each subject has one configuration (question count, time limit, pass mark, and whether the
student picks a single book, as for Technical Subject). Starting an exam draws a random set of
questions from the subject's question bank (or the chosen book's), stores it with the attempt
and copies the configuration, so later configuration changes never affect a running exam.

The question bank is the existing `questions` table: a question belongs to a chapter (module),
the chapter to a book and the book to a subject. A question counts toward the bank when it is
active, its chapter is published, its book and subject are active, and it has two to four
options with exactly one correct answer.

The server enforces the time limit: an attempt past its deadline is finalized with the answers
saved in time the next time anything reads it.
"""

import random
import re
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.book import Book
from app.models.exam_answer import ExamAnswer
from app.models.mock_exam_attempt import MockExamAttempt
from app.models.mock_exam_attempt_question import MockExamAttemptQuestion
from app.models.mock_exam_configuration import MockExamConfiguration
from app.models.module import Module
from app.models.question import SECTION_MOCK_EXAM, Question
from app.models.question_option import QuestionOption
from app.models.subject import Subject
from app.models.user import User
from app.schemas.subject_mock_exam import (
    MockExamAnswer,
    MockExamConfigurationUpdate,
    MockExamQuestionInput,
)

# Allowance for network delay on the last save/submit after the timer reaches zero.
DEADLINE_GRACE = timedelta(seconds=30)
# New attempts prefer questions the student did not see in this many recent attempts.
RECENT_ATTEMPTS = 3
OPTION_LABELS = "ABCD"

# Defaults offered for a subject that has no configuration yet, matched by name:
# (per_book, total_questions, duration_minutes). The saved configuration always wins.
DEFAULT_CONFIGURATION = {
    "aviation meteorology": (False, 50, 120),
    "air regulations": (False, 50, 120),
    "air navigation": (False, 100, 180),
    "technical general": (False, 100, 180),
    "radio telephony": (False, 50, 75),
    "technical subject": (True, 50, 75),
}
FALLBACK_CONFIGURATION = (False, 50, 120)

_random = random.SystemRandom()


class MockExamError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _now() -> datetime:
    return datetime.now(IST)


def defaults_for(subject: Subject) -> tuple[bool, int, int]:
    return DEFAULT_CONFIGURATION.get(" ".join(subject.name.lower().split()), FALLBACK_CONFIGURATION)


# ---------------------------------------------------------------- question bank


def _well_formed_questions():
    """IDs of questions with two to four options and exactly one correct answer."""
    return (
        select(QuestionOption.question_id)
        .group_by(QuestionOption.question_id)
        .having(
            func.count(QuestionOption.id).between(2, 4),
            func.count(QuestionOption.id).filter(QuestionOption.is_correct.is_(True)) == 1,
        )
    )


def _bank(subject_id: UUID | None = None, book_id: UUID | None = None):
    """Eligible Mock Exam questions of a subject, or of one book (MCQ Practice questions are
    never drawn).

    Book and chapter are optional on a question; when set, the book must be active and the
    chapter published. A question without a book is never drawn for a per-book exam.
    """
    statement = (
        select(Question.id)
        .join(Subject, Subject.id == Question.subject_id)
        .outerjoin(Book, Book.id == Question.book_id)
        .outerjoin(Module, Module.id == Question.module_id)
        .where(
            Question.section == SECTION_MOCK_EXAM,
            Question.is_active.is_(True),
            Subject.is_active.is_(True),
            or_(Question.book_id.is_(None), Book.is_active.is_(True)),
            or_(Question.module_id.is_(None), Module.is_published.is_(True)),
            Question.id.in_(_well_formed_questions()),
        )
    )
    if subject_id is not None:
        statement = statement.where(Question.subject_id == subject_id)
    if book_id is not None:
        statement = statement.where(Question.book_id == book_id)
    return statement


def _bank_counts(db: Session, subject_ids: list[UUID]) -> dict[UUID, dict[UUID | None, int]]:
    """Eligible question counts per subject and book (key None: questions without a book)."""
    if not subject_ids:
        return {}
    rows = db.execute(
        select(Question.subject_id, Question.book_id, func.count())
        .where(Question.id.in_(_bank().where(Question.subject_id.in_(subject_ids))))
        .group_by(Question.subject_id, Question.book_id)
    ).all()
    counts: dict[UUID, dict[UUID | None, int]] = {}
    for subject_id, book_id, count in rows:
        counts.setdefault(subject_id, {})[book_id] = count
    return counts


def _active_books(db: Session, subject_ids: list[UUID]) -> dict[UUID, list[Book]]:
    books: dict[UUID, list[Book]] = {}
    if subject_ids:
        for book in db.scalars(
            select(Book)
            .where(Book.subject_id.in_(subject_ids), Book.is_active.is_(True))
            .order_by(Book.display_order, Book.name)
        ):
            books.setdefault(book.subject_id, []).append(book)
    return books


# ---------------------------------------------------------------- student: subjects


def list_exam_subjects(db: Session) -> list[dict]:
    """Subjects with an active mock exam, with their settings and how many questions are ready."""
    rows = db.execute(
        select(MockExamConfiguration, Subject)
        .join(Subject, Subject.id == MockExamConfiguration.subject_id)
        .where(MockExamConfiguration.is_active.is_(True), Subject.is_active.is_(True))
        .order_by(Subject.display_order, Subject.name)
    ).all()
    subject_ids = [subject.id for _, subject in rows]
    counts = _bank_counts(db, subject_ids)
    books = _active_books(db, subject_ids)
    return [_subject_view(config, subject, counts.get(subject.id, {}), books.get(subject.id, [])) for config, subject in rows]


def _subject_view(config: MockExamConfiguration, subject: Subject, counts: dict[UUID | None, int], books: list[Book]) -> dict:
    # A whole-subject exam draws from every eligible question of the subject, with or without a book.
    available = sum(counts.values())
    book_options = [
        {
            "book_id": book.id,
            "book_name": book.name,
            "available_questions": counts.get(book.id, 0),
            "can_start": counts.get(book.id, 0) >= config.total_questions,
        }
        for book in books
    ] if config.per_book else []
    return {
        "subject_id": subject.id,
        "subject_name": subject.name,
        "subject_code": subject.code,
        "per_book": config.per_book,
        "total_questions": config.total_questions,
        "duration_minutes": config.duration_minutes,
        "available_questions": available,
        "can_start": any(b["can_start"] for b in book_options) if config.per_book else available >= config.total_questions,
        "books": book_options,
    }


def _active_configuration(db: Session, subject_id: UUID) -> tuple[MockExamConfiguration, Subject]:
    row = db.execute(
        select(MockExamConfiguration, Subject)
        .join(Subject, Subject.id == MockExamConfiguration.subject_id)
        .where(
            MockExamConfiguration.subject_id == subject_id,
            MockExamConfiguration.is_active.is_(True),
            Subject.is_active.is_(True),
        )
    ).first()
    if row is None:
        raise MockExamError(404, "No mock exam is available for this subject.")
    return row[0], row[1]


def get_exam_subject(db: Session, subject_id: UUID) -> dict:
    config, subject = _active_configuration(db, subject_id)
    return _subject_view(
        config,
        subject,
        _bank_counts(db, [subject.id]).get(subject.id, {}),
        _active_books(db, [subject.id]).get(subject.id, []),
    )


# ---------------------------------------------------------------- student: attempts


def _owned_attempt(db: Session, attempt_id: UUID, student_id: UUID, *, lock: bool = False) -> MockExamAttempt:
    statement = select(MockExamAttempt).where(
        MockExamAttempt.id == attempt_id, MockExamAttempt.student_id == student_id
    )
    # The row lock serializes saves and submits of one attempt, so it is finalized only once.
    attempt = db.scalar(statement.with_for_update() if lock else statement)
    if attempt is None:
        raise MockExamError(404, "Mock exam attempt not found.")
    return attempt


def _past_deadline(attempt: MockExamAttempt) -> bool:
    return _now() > attempt.expires_at + DEADLINE_GRACE


def _finalize(db: Session, attempt: MockExamAttempt, status: str) -> None:
    """Score the saved answers and close the attempt. Needs the attempt's row lock."""
    rows = list(
        db.scalars(select(MockExamAttemptQuestion).where(MockExamAttemptQuestion.attempt_id == attempt.id))
    )
    correct_by_question = dict(
        db.execute(
            select(QuestionOption.question_id, QuestionOption.id).where(
                QuestionOption.question_id.in_([row.question_id for row in rows]),
                QuestionOption.is_correct.is_(True),
            )
        ).all()
    ) if rows else {}
    correct = answered = 0
    for row in rows:
        row.correct_option_id = correct_by_question.get(row.question_id)
        row.is_correct = row.selected_option_id is not None and row.selected_option_id == row.correct_option_id
        answered += row.selected_option_id is not None
        correct += row.is_correct

    total = attempt.total_questions
    now = _now()
    attempt.status = status
    # An expired attempt ends at its deadline; a late submit inside the grace period counts in time.
    attempt.submitted_at = attempt.expires_at if status == "expired" else now
    attempt.correct_answers = correct
    attempt.incorrect_answers = answered - correct
    attempt.unanswered_questions = total - answered
    attempt.percentage = (Decimal(correct) * 100 / total).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    finished = min(attempt.submitted_at, attempt.expires_at)
    attempt.time_taken_seconds = max(0, int((finished - attempt.started_at).total_seconds()))


def _close_if_expired(db: Session, attempt: MockExamAttempt) -> bool:
    """Finalize a locked in-progress attempt whose time is up; commit. True if it was closed."""
    if attempt.status != "in_progress" or not _past_deadline(attempt):
        return False
    _finalize(db, attempt, "expired")
    _commit(db, "Could not close the expired mock exam.")
    return True


def close_expired_attempts(db: Session, student_id: UUID) -> None:
    """Finalize the student's attempts whose time ran out without a submit."""
    expired = db.scalars(
        select(MockExamAttempt)
        .where(
            MockExamAttempt.student_id == student_id,
            MockExamAttempt.status == "in_progress",
            MockExamAttempt.expires_at < _now() - DEADLINE_GRACE,
        )
        # Attempts locked by a concurrent save/submit are finalized by that request.
        .with_for_update(skip_locked=True)
    ).all()
    for attempt in expired:
        _finalize(db, attempt, "expired")
    _commit(db, "Could not close the expired mock exams.")


def _commit(db: Session, message: str) -> None:
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, message) from exc


def _choose_questions(pool: list[UUID], recent: set[UUID], count: int) -> list[UUID]:
    """A random set, preferring questions not seen in recent attempts; returned in random order."""
    fresh = [question_id for question_id in pool if question_id not in recent]
    if len(fresh) >= count:
        chosen = _random.sample(fresh, count)
    else:
        seen = [question_id for question_id in pool if question_id in recent]
        chosen = fresh + _random.sample(seen, count - len(fresh))
    _random.shuffle(chosen)
    return chosen


def _recent_question_ids(db: Session, student_id: UUID, subject_id: UUID, book_id: UUID | None) -> set[UUID]:
    recent_attempts = (
        select(MockExamAttempt.id)
        .where(
            MockExamAttempt.student_id == student_id,
            MockExamAttempt.subject_id == subject_id,
            MockExamAttempt.book_id.is_(None) if book_id is None else MockExamAttempt.book_id == book_id,
        )
        .order_by(MockExamAttempt.created_at.desc())
        .limit(RECENT_ATTEMPTS)
        .subquery()
    )
    return set(
        db.scalars(
            select(MockExamAttemptQuestion.question_id).where(
                MockExamAttemptQuestion.attempt_id.in_(select(recent_attempts.c.id))
            )
        )
    )


def _in_progress(db: Session, student_id: UUID) -> MockExamAttempt | None:
    return db.scalar(
        select(MockExamAttempt)
        .where(MockExamAttempt.student_id == student_id, MockExamAttempt.status == "in_progress")
        .with_for_update()
    )


def start_attempt(db: Session, user: User, subject_id: UUID, book_id: UUID | None) -> tuple[MockExamAttempt, bool]:
    """Start a new attempt, or resume the same exam if it is already running. (attempt, created)."""
    close_expired_attempts(db, user.id)
    config, subject = _active_configuration(db, subject_id)

    book = None
    if config.per_book:
        if book_id is None:
            raise MockExamError(422, f"Choose a book for the {subject.name} mock exam.")
        book = db.get(Book, book_id)
        if book is None or book.subject_id != subject.id or not book.is_active:
            raise MockExamError(404, f"This book is not part of {subject.name}.")
    elif book_id is not None:
        raise MockExamError(422, f"The {subject.name} mock exam covers the whole subject; do not choose a book.")

    # Mock exams are open to every signed-in student.
    running = _in_progress(db, user.id)
    if running is not None and not _close_if_expired(db, running):
        if running.subject_id == subject.id and running.book_id == (book.id if book else None):
            db.commit()  # release the row lock
            return running, False
        db.commit()
        raise MockExamError(409, "You already have a mock exam in progress. Submit it before starting another.")

    pool = list(db.scalars(_bank(subject_id=subject.id, book_id=book.id if book else None)))
    required = config.total_questions
    if len(pool) < required:
        scope = f"the book {book.name}" if book else subject.name
        raise MockExamError(
            409,
            f"Not enough questions to start: this exam needs {required} questions, "
            f"but {scope} has {len(pool)} available.",
        )

    chosen = _choose_questions(pool, _recent_question_ids(db, user.id, subject.id, book.id if book else None), required)
    options: dict[UUID, list[UUID]] = {}
    for question_id, option_id in db.execute(
        select(QuestionOption.question_id, QuestionOption.id).where(QuestionOption.question_id.in_(chosen))
    ):
        options.setdefault(question_id, []).append(option_id)

    now = _now()
    attempt = MockExamAttempt(
        student_id=user.id,
        subject_id=subject.id,
        book_id=book.id if book else None,
        total_questions=required,
        duration_minutes=config.duration_minutes,
        started_at=now,
        expires_at=now + timedelta(minutes=config.duration_minutes),
        status="in_progress",
    )
    try:
        db.add(attempt)
        db.flush()
        for order, question_id in enumerate(chosen, start=1):
            option_ids = options[question_id]
            _random.shuffle(option_ids)
            db.add(
                MockExamAttemptQuestion(
                    attempt_id=attempt.id,
                    question_id=question_id,
                    question_order=order,
                    option_order=[str(option_id) for option_id in option_ids],
                )
            )
        db.commit()
    except IntegrityError as exc:
        # A parallel request started an exam first.
        db.rollback()
        raise MockExamError(409, "A mock exam was just started in another tab. Reload to continue it.") from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, "Could not start the mock exam.") from exc
    db.refresh(attempt)
    return attempt, True


def _attempt_views(db: Session, attempts: list[MockExamAttempt]) -> list[dict]:
    """Attempts with subject/book names and answered counts, in two queries."""
    if not attempts:
        return []
    ids = [attempt.id for attempt in attempts]
    answered = dict(
        db.execute(
            select(MockExamAttemptQuestion.attempt_id, func.count(MockExamAttemptQuestion.id))
            .where(
                MockExamAttemptQuestion.attempt_id.in_(ids),
                MockExamAttemptQuestion.selected_option_id.is_not(None),
            )
            .group_by(MockExamAttemptQuestion.attempt_id)
        ).all()
    )
    subjects = dict(db.execute(select(Subject.id, Subject.name).where(Subject.id.in_({a.subject_id for a in attempts}))).all())
    book_ids = {a.book_id for a in attempts if a.book_id}
    books = dict(db.execute(select(Book.id, Book.name).where(Book.id.in_(book_ids))).all()) if book_ids else {}
    now = _now()
    views = []
    for attempt in attempts:
        finalized = attempt.status != "in_progress"
        views.append(
            {
                "id": attempt.id,
                "subject_id": attempt.subject_id,
                "subject_name": subjects.get(attempt.subject_id, ""),
                "book_id": attempt.book_id,
                "book_name": books.get(attempt.book_id) if attempt.book_id else None,
                "total_questions": attempt.total_questions,
                "duration_minutes": attempt.duration_minutes,
                "status": attempt.status,
                "started_at": attempt.started_at,
                "expires_at": attempt.expires_at,
                "submitted_at": attempt.submitted_at,
                "server_time": now,
                "answered_questions": answered.get(attempt.id, 0),
                **(
                    {
                        "correct_answers": attempt.correct_answers,
                        "incorrect_answers": attempt.incorrect_answers,
                        "unanswered_questions": attempt.unanswered_questions,
                        "percentage": attempt.percentage,
                        "time_taken_seconds": attempt.time_taken_seconds,
                    }
                    if finalized
                    else {}
                ),
            }
        )
    return views


def attempt_view(db: Session, attempt: MockExamAttempt) -> dict:
    return _attempt_views(db, [attempt])[0]


def get_attempt(db: Session, student_id: UUID, attempt_id: UUID) -> MockExamAttempt:
    attempt = _owned_attempt(db, attempt_id, student_id, lock=True)
    if not _close_if_expired(db, attempt):
        db.commit()  # release the row lock
    return attempt


def get_active_attempt(db: Session, student_id: UUID) -> MockExamAttempt | None:
    close_expired_attempts(db, student_id)
    return db.scalar(
        select(MockExamAttempt).where(
            MockExamAttempt.student_id == student_id, MockExamAttempt.status == "in_progress"
        )
    )


def list_history(db: Session, student_id: UUID, limit: int, offset: int) -> list[dict]:
    close_expired_attempts(db, student_id)
    attempts = list(
        db.scalars(
            select(MockExamAttempt)
            .where(MockExamAttempt.student_id == student_id)
            .order_by(MockExamAttempt.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    )
    return _attempt_views(db, attempts)


def _paper_rows(db: Session, attempt: MockExamAttempt):
    rows = list(
        db.execute(
            select(MockExamAttemptQuestion, Question)
            .join(Question, Question.id == MockExamAttemptQuestion.question_id)
            .where(MockExamAttemptQuestion.attempt_id == attempt.id)
            .order_by(MockExamAttemptQuestion.question_order)
        ).all()
    )
    options = {
        option.id: option
        for option in db.scalars(
            select(QuestionOption).where(QuestionOption.question_id.in_([question.id for _, question in rows]))
        )
    } if rows else {}
    return rows, options


def _shown_options(row: MockExamAttemptQuestion, options: dict) -> list[dict]:
    shown = []
    for option_id in row.option_order:
        option = options.get(UUID(option_id))
        if option is not None:
            shown.append({"id": option.id, "label": OPTION_LABELS[len(shown)], "option_text": option.option_text})
    return shown


def get_paper(db: Session, student_id: UUID, attempt_id: UUID) -> list[dict]:
    """The questions of a running attempt, without the answer key."""
    attempt = get_attempt(db, student_id, attempt_id)
    if attempt.status != "in_progress":
        raise MockExamError(409, "This mock exam is finished. Open the result to review it.")
    rows, options = _paper_rows(db, attempt)
    return [
        {
            "question_id": question.id,
            "question_order": row.question_order,
            "question_text": question.question_text,
            "options": _shown_options(row, options),
            "selected_option_id": row.selected_option_id,
        }
        for row, question in rows
    ]


def _save_answers(db: Session, attempt: MockExamAttempt, answers: list[MockExamAnswer]) -> list[MockExamAttemptQuestion]:
    by_question = {answer.question_id: answer.selected_option_id for answer in answers}
    if len(by_question) != len(answers):
        raise MockExamError(422, "Each question can be answered once per request.")
    if not by_question:
        return []
    rows = {
        row.question_id: row
        for row in db.scalars(
            select(MockExamAttemptQuestion).where(
                MockExamAttemptQuestion.attempt_id == attempt.id,
                MockExamAttemptQuestion.question_id.in_(list(by_question)),
            )
        )
    }
    if len(rows) != len(by_question):
        raise MockExamError(422, "Answers must be for questions in this mock exam.")
    now = _now()
    for question_id, option_id in by_question.items():
        row = rows[question_id]
        if option_id is not None and str(option_id) not in row.option_order:
            raise MockExamError(422, "The selected option does not belong to this question.")
        row.selected_option_id = option_id
        row.answered_at = now if option_id is not None else None
    return list(rows.values())


def save_answers(db: Session, student_id: UUID, attempt_id: UUID, answers: list[MockExamAnswer]) -> list[MockExamAttemptQuestion]:
    attempt = _owned_attempt(db, attempt_id, student_id, lock=True)
    if _close_if_expired(db, attempt):
        raise MockExamError(409, "Time is up. The exam was submitted with the answers saved in time.")
    if attempt.status != "in_progress":
        db.commit()
        raise MockExamError(409, "This mock exam is already submitted; answers cannot be changed.")
    try:
        saved = _save_answers(db, attempt, answers)
    except MockExamError:
        db.rollback()
        raise
    _commit(db, "Could not save the answers.")
    return saved


def submit_attempt(db: Session, student_id: UUID, attempt_id: UUID, answers: list[MockExamAnswer]) -> MockExamAttempt:
    """Finalize an attempt exactly once.

    Before the deadline it is "submitted". At the deadline (the page's automatic submit) it is
    "expired"; answers sent with it still count during the short network grace period, and are
    ignored after that.
    """
    attempt = _owned_attempt(db, attempt_id, student_id, lock=True)
    if attempt.status != "in_progress":
        db.commit()
        raise MockExamError(409, "This mock exam has already been submitted.")
    if _past_deadline(attempt):
        _finalize(db, attempt, "expired")
    else:
        try:
            _save_answers(db, attempt, answers)
        except MockExamError:
            db.rollback()
            raise
        db.flush()
        _finalize(db, attempt, "expired" if _now() >= attempt.expires_at else "submitted")
    _commit(db, "Could not submit the mock exam.")
    db.refresh(attempt)
    return attempt


def _finished_attempt(db: Session, student_id: UUID, attempt_id: UUID) -> MockExamAttempt:
    attempt = get_attempt(db, student_id, attempt_id)
    if attempt.status == "in_progress":
        raise MockExamError(409, "The result is available after the exam is submitted.")
    return attempt


def get_result(db: Session, student_id: UUID, attempt_id: UUID) -> dict:
    return attempt_view(db, _finished_attempt(db, student_id, attempt_id))


def get_review(db: Session, student_id: UUID, attempt_id: UUID) -> list[dict]:
    """Every question with the student's answer, the correct answer and the explanation."""
    attempt = _finished_attempt(db, student_id, attempt_id)
    rows, options = _paper_rows(db, attempt)
    review = []
    for row, question in rows:
        if row.selected_option_id is None:
            status = "not_attempted"
        else:
            status = "correct" if row.is_correct else "incorrect"
        review.append(
            {
                "question_id": question.id,
                "question_order": row.question_order,
                "question_text": question.question_text,
                "options": _shown_options(row, options),
                "selected_option_id": row.selected_option_id,
                "correct_option_id": row.correct_option_id,
                "status": status,
                "explanation": question.explanation,
            }
        )
    return review


def finished_attempt_summaries(db: Session, student_id: UUID, limit: int) -> list[dict]:
    """Finalized attempts shaped like the dashboard's exam results (newest first)."""
    close_expired_attempts(db, student_id)
    rows = db.execute(
        select(MockExamAttempt, Subject.name, Book.name)
        .join(Subject, Subject.id == MockExamAttempt.subject_id)
        .outerjoin(Book, Book.id == MockExamAttempt.book_id)
        .where(MockExamAttempt.student_id == student_id, MockExamAttempt.status != "in_progress")
        .order_by(MockExamAttempt.submitted_at.desc())
        .limit(limit)
    ).all()
    return [
        {
            "attempt_id": attempt.id,
            "exam_title": f"{subject_name} · {book_name} Mock Exam" if book_name else f"{subject_name} Mock Exam",
            "subject_name": subject_name,
            "score": attempt.correct_answers,
            "percentage": attempt.percentage,
            # Subject-wise mock exams have no pass mark.
            "is_passed": None,
            "submitted_at": attempt.submitted_at,
        }
        for attempt, subject_name, book_name in rows
    ]


# ---------------------------------------------------------------- admin: configuration


def list_configurations(db: Session) -> list[dict]:
    """Every subject with its saved configuration (or the defaults) and its question bank size."""
    subjects = list(db.scalars(select(Subject).order_by(Subject.display_order, Subject.name)))
    configs = {
        config.subject_id: config
        for config in db.scalars(select(MockExamConfiguration))
    }
    subject_ids = [subject.id for subject in subjects]
    counts = _bank_counts(db, subject_ids)
    books: dict[UUID, list[Book]] = {}
    if subject_ids:
        for book in db.scalars(
            select(Book).where(Book.subject_id.in_(subject_ids)).order_by(Book.display_order, Book.name)
        ):
            books.setdefault(book.subject_id, []).append(book)
    return [_configuration_view(subject, configs.get(subject.id), counts.get(subject.id, {}), books.get(subject.id, [])) for subject in subjects]


def _configuration_view(subject: Subject, config: MockExamConfiguration | None, counts: dict, books: list[Book]) -> dict:
    per_book, total, minutes = defaults_for(subject)
    return {
        "subject_id": subject.id,
        "subject_name": subject.name,
        "subject_code": subject.code,
        "subject_is_active": subject.is_active,
        "configured": config is not None,
        "per_book": config.per_book if config else per_book,
        "total_questions": config.total_questions if config else total,
        "duration_minutes": config.duration_minutes if config else minutes,
        "is_active": config.is_active if config else False,
        "available_questions": sum(counts.values()),
        "questions_without_book": counts.get(None, 0),
        "books": [
            {
                "book_id": book.id,
                "book_name": book.name,
                "is_active": book.is_active,
                "available_questions": counts.get(book.id, 0) if book.is_active else 0,
            }
            for book in books
        ],
        "updated_at": config.updated_at if config else None,
    }


def save_configuration(db: Session, admin: User, subject_id: UUID, payload: MockExamConfigurationUpdate) -> dict:
    """Create or update a subject's configuration. Running attempts keep their own copy."""
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise MockExamError(404, "Subject not found.")
    config = db.scalar(
        select(MockExamConfiguration).where(MockExamConfiguration.subject_id == subject_id).with_for_update()
    )
    if config is None:
        config = MockExamConfiguration(subject_id=subject_id)
        db.add(config)
    for field, value in payload.model_dump().items():
        setattr(config, field, value)
    config.updated_by = admin.id
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise MockExamError(409, "The configuration was changed at the same time; reload and try again.") from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, "Could not save the mock exam configuration.") from exc
    return next(view for view in list_configurations(db) if view["subject_id"] == subject_id)


# ---------------------------------------------------------------- admin: question bank


def _question_rows(db: Session, question_ids: list[UUID]) -> list[dict]:
    if not question_ids:
        return []
    rows = db.execute(
        select(Question, Module, Book, Subject)
        .join(Subject, Subject.id == Question.subject_id)
        .outerjoin(Book, Book.id == Question.book_id)
        .outerjoin(Module, Module.id == Question.module_id)
        .where(Question.id.in_(question_ids), Question.section == SECTION_MOCK_EXAM)
    ).all()
    options: dict[UUID, list[QuestionOption]] = {}
    for option in db.scalars(
        select(QuestionOption)
        .where(QuestionOption.question_id.in_(question_ids))
        .order_by(QuestionOption.display_order, QuestionOption.option_key)
    ):
        options.setdefault(option.question_id, []).append(option)
    eligible = set(db.scalars(_bank().where(Question.id.in_(question_ids))))
    by_id = {
        question.id: {
            "id": question.id,
            "subject_id": subject.id,
            "subject_name": subject.name,
            "book_id": book.id if book else None,
            "book_name": book.name if book else None,
            "module_id": module.id if module else None,
            "module_title": module.title if module else None,
            "question_text": question.question_text,
            "explanation": question.explanation,
            "difficulty": question.difficulty,
            "is_free": question.is_free,
            "is_active": question.is_active,
            "eligible": question.id in eligible,
            "options": options.get(question.id, []),
            "created_at": question.created_at,
            "updated_at": question.updated_at,
        }
        for question, module, book, subject in rows
    }
    return [by_id[question_id] for question_id in question_ids if question_id in by_id]


def _escape_like(value: str) -> str:
    return re.sub(r"([\\%_])", r"\\\1", value)


def list_bank_questions(
    db: Session,
    *,
    subject_id: UUID | None,
    book_id: UUID | None,
    module_id: UUID | None,
    search: str | None,
    is_active: bool | None,
    limit: int,
    offset: int,
) -> dict:
    if book_id is not None and subject_id is not None:
        book = db.get(Book, book_id)
        if book is None or book.subject_id != subject_id:
            raise MockExamError(422, "This book does not belong to the selected subject.")
    statement = select(Question.id).where(Question.section == SECTION_MOCK_EXAM)
    if subject_id is not None:
        statement = statement.where(Question.subject_id == subject_id)
    if book_id is not None:
        statement = statement.where(Question.book_id == book_id)
    if module_id is not None:
        statement = statement.where(Question.module_id == module_id)
    if is_active is not None:
        statement = statement.where(Question.is_active.is_(is_active))
    if search and search.strip():
        pattern = f"%{_escape_like(search.strip())}%"
        statement = statement.where(
            or_(Question.question_text.ilike(pattern, escape="\\"), Question.explanation.ilike(pattern, escape="\\"))
        )
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    ids = list(db.scalars(statement.order_by(Question.created_at.desc(), Question.id).limit(limit).offset(offset)))
    return {"items": _question_rows(db, ids), "total": total}


def get_bank_question(db: Session, question_id: UUID) -> dict:
    rows = _question_rows(db, [question_id])
    if not rows:
        raise MockExamError(404, "Question not found.")
    return rows[0]


def _checked_scope(db: Session, payload: MockExamQuestionInput) -> dict:
    """Subject (required) with the optional book and chapter, after checking they belong together."""
    subject = db.get(Subject, payload.subject_id)
    if subject is None:
        raise MockExamError(422, "Choose an existing subject.")
    book = db.get(Book, payload.book_id) if payload.book_id else None
    if payload.book_id and (book is None or book.subject_id != subject.id):
        raise MockExamError(422, f"This book does not belong to {subject.name}.")
    if book is None and _is_per_book(db, subject):
        raise MockExamError(422, f"Choose a book: {subject.name} exams are taken one book at a time.")
    if payload.module_id:
        if book is None:
            raise MockExamError(422, "Choose the chapter's book too.")
        module = db.get(Module, payload.module_id)
        if module is None or module.book_id != book.id:
            raise MockExamError(422, f"This chapter does not belong to the book {book.name}.")
    return {"subject_id": subject.id, "book_id": payload.book_id, "module_id": payload.module_id}


def _is_per_book(db: Session, subject: Subject) -> bool:
    """Whether the subject's mock exams are taken one book at a time (saved setting, else default)."""
    per_book = db.scalar(select(MockExamConfiguration.per_book).where(MockExamConfiguration.subject_id == subject.id))
    return defaults_for(subject)[0] if per_book is None else per_book


def create_bank_question(db: Session, admin: User, payload: MockExamQuestionInput) -> dict:
    question = Question(
        **_checked_scope(db, payload),
        section=SECTION_MOCK_EXAM,
        question_text=payload.question_text,
        explanation=payload.explanation,
        difficulty=payload.difficulty,
        is_free=payload.is_free,
        is_active=payload.is_active,
        created_by=admin.id,
        updated_by=admin.id,
    )
    try:
        db.add(question)
        db.flush()
        db.add_all(
            QuestionOption(
                question_id=question.id,
                option_text=option.option_text,
                option_key=OPTION_LABELS[index],
                is_correct=option.is_correct,
                display_order=index,
            )
            for index, option in enumerate(payload.options)
        )
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, "Could not save the question.") from exc
    return get_bank_question(db, question.id)


def _option_in_results(db: Session, option_ids: list[UUID]) -> bool:
    """Whether options were chosen or marked correct in finished exam results."""
    if not option_ids:
        return False
    return bool(
        db.scalar(
            select(MockExamAttemptQuestion.id)
            .where(
                or_(
                    MockExamAttemptQuestion.selected_option_id.in_(option_ids),
                    MockExamAttemptQuestion.correct_option_id.in_(option_ids),
                )
            )
            .limit(1)
        )
        or db.scalar(select(ExamAnswer.id).where(ExamAnswer.selected_option_id.in_(option_ids)).limit(1))
    )


def update_bank_question(db: Session, admin: User, question_id: UUID, payload: MockExamQuestionInput) -> dict:
    question = db.scalar(
        select(Question).where(Question.id == question_id, Question.section == SECTION_MOCK_EXAM).with_for_update()
    )
    if question is None:
        raise MockExamError(404, "Question not found.")
    scope = _checked_scope(db, payload)
    existing = list(
        db.scalars(
            select(QuestionOption)
            .where(QuestionOption.question_id == question_id)
            .order_by(QuestionOption.display_order, QuestionOption.option_key)
        )
    )
    removed = existing[len(payload.options):]
    if _option_in_results(db, [option.id for option in removed]):
        db.rollback()
        raise MockExamError(
            409,
            "An option you removed appears in students' exam results. Keep the same number of options "
            "(edit their text instead) or deactivate this question and add a new one.",
        )
    for field, value in scope.items():
        setattr(question, field, value)
    question.question_text = payload.question_text
    question.explanation = payload.explanation
    question.difficulty = payload.difficulty
    question.is_free = payload.is_free
    question.is_active = payload.is_active
    question.updated_by = admin.id
    try:
        # Keep option rows in place (their IDs are referenced by answers); update them by position.
        for index, option in enumerate(payload.options):
            if index < len(existing):
                row = existing[index]
            else:
                row = QuestionOption(question_id=question_id)
                db.add(row)
            row.option_text = option.option_text
            row.option_key = OPTION_LABELS[index]
            row.is_correct = option.is_correct
            row.display_order = index
        for option in removed:
            db.delete(option)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, "Could not save the question.") from exc
    return get_bank_question(db, question_id)


def delete_bank_question(db: Session, question_id: UUID) -> dict:
    """Delete a question; one that appears in exam results is deactivated instead."""
    question = db.get(Question, question_id)
    if question is None or question.section != SECTION_MOCK_EXAM:
        raise MockExamError(404, "Question not found.")
    in_results = db.scalar(
        select(MockExamAttemptQuestion.id).where(MockExamAttemptQuestion.question_id == question_id).limit(1)
    ) or db.scalar(select(ExamAnswer.id).where(ExamAnswer.question_id == question_id).limit(1))
    try:
        if in_results:
            question.is_active = False
            db.commit()
            return {
                "result": "deactivated",
                "detail": "This question appears in students' exam results, so it was removed from the "
                "question bank (deactivated) instead of being deleted.",
            }
        db.delete(question)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamError(500, "Could not delete the question.") from exc
    return {"result": "deleted", "detail": "The question was deleted."}
