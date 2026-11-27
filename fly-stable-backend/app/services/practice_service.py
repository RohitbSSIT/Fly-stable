"""MCQ practice with instant feedback, and per-module study progress."""

from datetime import datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.book import Book
from app.models.exam_attempt import ExamAttempt
from app.models.mock_exam import MockExam
from app.models.module import Module
from app.models.practice_answer import PracticeAnswer
from app.models.question import SECTION_PRACTICE, Question
from app.models.question_option import QuestionOption
from app.models.study_progress import StudyProgress
from app.models.subject import Subject
from app.models.user import User
from app.services.entitlement_service import ensure_module_access
from app.services.exam_attempt_service import close_expired_attempts
from app.services.subject_mock_exam_service import finished_attempt_summaries


def _published_module(db: Session, module_id: UUID) -> Module:
    module = db.scalar(
        select(Module)
        .join(Book, Book.id == Module.book_id)
        .join(Subject, Subject.id == Book.subject_id)
        .where(
            Module.id == module_id,
            Module.is_published.is_(True),
            Book.is_active.is_(True),
            Subject.is_active.is_(True),
        )
    )
    if module is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found.")
    return module


def _active_book(db: Session, book_id: UUID) -> Book:
    """An active book of an active subject (where book-level practice questions live)."""
    book = db.scalar(
        select(Book)
        .join(Subject, Subject.id == Book.subject_id)
        .where(Book.id == book_id, Book.is_active.is_(True), Subject.is_active.is_(True))
    )
    if book is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return book


def _visible_questions(module: Module):
    """The module's active MCQ Practice questions. Practice is free for every signed-in student,
    so no plan or purchase is checked; Mock Exam questions are never listed here."""
    return select(Question).where(
        Question.module_id == module.id,
        Question.section == SECTION_PRACTICE,
        Question.is_active.is_(True),
    )


def _visible_book_questions(book: Book):
    """Active MCQ Practice questions placed directly in the book (no chapter); same rules as above."""
    return select(Question).where(
        Question.book_id == book.id,
        Question.module_id.is_(None),
        Question.section == SECTION_PRACTICE,
        Question.is_active.is_(True),
    )


def list_practice_questions(
    db: Session, user: User, module_id: UUID, limit: int, offset: int
) -> list[dict]:
    module = _published_module(db, module_id)
    return _with_options(db, _visible_questions(module), limit, offset)


def list_book_practice_questions(
    db: Session, user: User, book_id: UUID, limit: int, offset: int
) -> list[dict]:
    """The book's own practice questions (those without a chapter)."""
    book = _active_book(db, book_id)
    return _with_options(db, _visible_book_questions(book), limit, offset)


def _with_options(db: Session, statement, limit: int, offset: int) -> list[dict]:
    questions = list(
        db.scalars(
            statement
            .order_by(Question.created_at, Question.id)
            .limit(limit)
            .offset(offset)
        ).all()
    )
    options: dict[UUID, list[QuestionOption]] = {}
    if questions:
        for option in db.scalars(
            select(QuestionOption)
            .where(QuestionOption.question_id.in_([q.id for q in questions]))
            .order_by(QuestionOption.display_order, QuestionOption.option_key)
        ):
            options.setdefault(option.question_id, []).append(option)
    return [
        {
            "id": question.id,
            "question_text": question.question_text,
            "difficulty": question.difficulty,
            "category": question.category,
            "is_free": question.is_free,
            "options": options.get(question.id, []),
        }
        for question in questions
    ]


def answer_question(db: Session, user: User, question_id: UUID, option_id: UUID) -> dict:
    question = db.get(Question, question_id)
    if question is None or not question.is_active or question.section != SECTION_PRACTICE:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")
    if question.module_id is not None:
        _published_module(db, question.module_id)
    else:
        _active_book(db, question.book_id)

    options = list(db.scalars(select(QuestionOption).where(QuestionOption.question_id == question.id)))
    selected = next((option for option in options if option.id == option_id), None)
    if selected is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The selected option does not belong to this question.",
        )
    db.add(
        PracticeAnswer(
            user_id=user.id,
            question_id=question.id,
            selected_option_id=selected.id,
            is_correct=selected.is_correct,
        )
    )
    db.commit()
    return {
        "question_id": question.id,
        "selected_option_id": selected.id,
        "is_correct": selected.is_correct,
        "correct_option_id": next((option.id for option in options if option.is_correct), None),
        "explanation": question.explanation,
    }


def list_practice_history(
    db: Session, user: User, module_id: UUID | None, limit: int, offset: int
) -> list[PracticeAnswer]:
    statement = select(PracticeAnswer).where(PracticeAnswer.user_id == user.id)
    if module_id is not None:
        statement = statement.join(Question, Question.id == PracticeAnswer.question_id).where(
            Question.module_id == module_id
        )
    statement = statement.order_by(PracticeAnswer.answered_at.desc()).limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def practice_summary(db: Session, user: User, module_id: UUID) -> dict:
    module = _published_module(db, module_id)
    available = db.scalar(
        select(func.count()).select_from(_visible_questions(module).subquery())
    )
    attempted, answers, correct = db.execute(
        select(
            func.count(func.distinct(PracticeAnswer.question_id)),
            func.count(PracticeAnswer.id),
            func.count(PracticeAnswer.id).filter(PracticeAnswer.is_correct.is_(True)),
        )
        .join(Question, Question.id == PracticeAnswer.question_id)
        .where(PracticeAnswer.user_id == user.id, Question.module_id == module.id)
    ).one()
    return {
        "module_id": module.id,
        "available_questions": available,
        "attempted_questions": attempted,
        "answers": answers,
        "correct_answers": correct,
    }


def performance_summary(db: Session, user: User) -> dict:
    """The student's completed mock exams and per-subject practice/progress totals."""
    close_expired_attempts(user.id, db)
    exams = db.execute(
        select(ExamAttempt, MockExam.title, Subject.name)
        .join(MockExam, MockExam.id == ExamAttempt.exam_id)
        .join(Subject, Subject.id == MockExam.subject_id)
        .where(ExamAttempt.student_id == user.id, ExamAttempt.status == "completed")
        .order_by(ExamAttempt.submitted_at.desc())
        .limit(100)
    ).all()

    exam_results = [
        {
            "attempt_id": attempt.id,
            "exam_title": title,
            "subject_name": subject_name,
            "score": attempt.score,
            "percentage": attempt.percentage,
            "is_passed": attempt.is_passed,
            "submitted_at": attempt.submitted_at,
        }
        for attempt, title, subject_name in exams
    ]
    # Subject-wise mock exams appear alongside the hand-built ones, newest first.
    exam_results += finished_attempt_summaries(db, user.id, limit=100)
    exam_results.sort(key=lambda result: result["submitted_at"], reverse=True)
    return {"exams": exam_results[:100], "subjects": subject_performance(db, user.id)}


def subject_performance(db: Session, user_id: UUID) -> list[dict]:
    """Read existing practice and completion totals without finalizing exam attempts."""
    practice = db.execute(
        select(
            Question.subject_id,
            func.count(PracticeAnswer.id),
            func.count(PracticeAnswer.id).filter(PracticeAnswer.is_correct.is_(True)),
        )
        .join(Question, Question.id == PracticeAnswer.question_id)
        .where(PracticeAnswer.user_id == user_id)
        .group_by(Question.subject_id)
    ).all()
    completed = db.execute(
        select(Book.subject_id, func.count(StudyProgress.id))
        .join(Module, Module.id == StudyProgress.module_id)
        .join(Book, Book.id == Module.book_id)
        .where(StudyProgress.user_id == user_id, StudyProgress.status == "completed")
        .group_by(Book.subject_id)
    ).all()

    practice_by_subject = {subject_id: (answers, correct) for subject_id, answers, correct in practice}
    completed_by_subject = dict(completed)
    subject_ids = set(practice_by_subject) | set(completed_by_subject)
    names = dict(
        db.execute(select(Subject.id, Subject.name).where(Subject.id.in_(subject_ids))).all()
    ) if subject_ids else {}
    return sorted(
        (
            {
                "subject_id": subject_id,
                "subject_name": names[subject_id],
                "practice_answers": practice_by_subject.get(subject_id, (0, 0))[0],
                "practice_correct": practice_by_subject.get(subject_id, (0, 0))[1],
                "modules_completed": completed_by_subject.get(subject_id, 0),
            }
            for subject_id in subject_ids
        ),
        key=lambda item: item["subject_name"],
    )


def update_progress(db: Session, user: User, module_id: UUID, new_status: str) -> StudyProgress:
    """Record that the student opened or finished a module. Completion is never undone."""
    module = _published_module(db, module_id)
    ensure_module_access(db, user, module)
    now = datetime.now(IST)
    completed_at = now if new_status == "completed" else None
    statement = insert(StudyProgress).values(
        user_id=user.id,
        module_id=module.id,
        status=new_status,
        started_at=now,
        completed_at=completed_at,
        last_accessed_at=now,
    )
    statement = statement.on_conflict_do_update(
        constraint="uq_study_progress_user_module",
        set_={
            "last_accessed_at": now,
            "status": case(
                (StudyProgress.status == "completed", "completed"), else_=statement.excluded.status
            ),
            "completed_at": func.coalesce(StudyProgress.completed_at, statement.excluded.completed_at),
        },
    )
    db.execute(statement)
    db.commit()
    return db.scalar(
        select(StudyProgress).where(StudyProgress.user_id == user.id, StudyProgress.module_id == module.id)
    )


def list_progress(db: Session, user: User) -> list[StudyProgress]:
    return list(
        db.scalars(
            select(StudyProgress)
            .where(StudyProgress.user_id == user.id)
            .order_by(StudyProgress.last_accessed_at.desc())
        ).all()
    )
