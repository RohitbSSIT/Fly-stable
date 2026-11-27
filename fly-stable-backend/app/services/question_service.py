from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.module import Module
from app.models.question import SECTION_PRACTICE, Question
from app.models.question_option import QuestionOption
from app.schemas.question import (
    QuestionCreate,
    QuestionOptionCreate,
    QuestionOptionUpdate,
    QuestionUpdate,
)


# This service manages the MCQ Practice question set only (Mock Exam questions have their own
# admin endpoints): every lookup below is limited to practice questions.


class QuestionServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _scope(db: Session, book_id: UUID | None, module_id: UUID | None) -> dict:
    """The subject, book and optional chapter (module) of a practice question, checked to belong together.

    A chapter without a book means the chapter's own book. A chapter from another book is refused.
    """
    if module_id is not None:
        module_book = db.scalar(select(Module.book_id).where(Module.id == module_id))
        if module_book is None:
            raise QuestionServiceError(400, "Invalid chapter ID.")
        if book_id is not None and module_book != book_id:
            raise QuestionServiceError(422, "The selected chapter does not belong to the selected book.")
        book_id = module_book
    if book_id is None:
        raise QuestionServiceError(422, "Choose a book (the chapter is optional).")
    subject_id = db.scalar(select(Book.subject_id).where(Book.id == book_id))
    if subject_id is None:
        raise QuestionServiceError(400, "Invalid book ID.")
    return {"subject_id": subject_id, "book_id": book_id, "module_id": module_id}


def create_question(payload: QuestionCreate, db: Session) -> Question:
    question = Question(
        **(payload.model_dump() | _scope(db, payload.book_id, payload.module_id)), section=SECTION_PRACTICE
    )
    try:
        db.add(question)
        db.commit()
        db.refresh(question)
        return question
    except IntegrityError as exc:
        db.rollback()
        raise QuestionServiceError(
            400, "Invalid book or chapter, or a related database constraint."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise QuestionServiceError(500, "Could not create question.") from exc


def get_questions(
    db: Session,
    module_id: UUID | None = None,
    difficulty: str | None = None,
    category: str | None = None,
    is_free: bool | None = None,
    is_active: bool | None = None,
    limit: int | None = None,
    offset: int = 0,
    book_id: UUID | None = None,
    without_chapter: bool = False,
) -> list[Question]:
    """Practice questions, optionally of one chapter, of one book, or (`without_chapter`) only those
    placed directly in the book."""
    statement = select(Question).where(Question.section == SECTION_PRACTICE)
    if module_id is not None:
        statement = statement.where(Question.module_id == module_id)
    if book_id is not None:
        statement = statement.where(Question.book_id == book_id)
    if without_chapter:
        statement = statement.where(Question.module_id.is_(None))
    if difficulty is not None:
        if difficulty not in {"easy", "medium", "hard"}:
            raise QuestionServiceError(
                422, "Difficulty must be easy, medium, or hard."
            )
        statement = statement.where(Question.difficulty == difficulty)
    if category is not None:
        statement = statement.where(Question.category == category)
    if is_free is not None:
        statement = statement.where(Question.is_free == is_free)
    if is_active is not None:
        statement = statement.where(Question.is_active == is_active)
    statement = statement.order_by(Question.created_at.desc()).limit(limit).offset(offset)
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError as exc:
        raise QuestionServiceError(500, "Could not retrieve questions.") from exc


def get_question(question_id: UUID, db: Session) -> Question:
    question = db.get(Question, question_id)
    if question is None or question.section != SECTION_PRACTICE:
        raise QuestionServiceError(404, "Question not found.")
    return question


def update_question(
    question_id: UUID, payload: QuestionUpdate, db: Session
) -> Question:
    question = get_question(question_id, db)
    updates = payload.model_dump(exclude_unset=True)
    for field in ("book_id", "question_text", "difficulty"):
        if field in updates and updates[field] is None:
            raise QuestionServiceError(422, f"{field} cannot be null.")
    if "book_id" in updates or "module_id" in updates:
        # Unchanged parts keep their value: a chapter alone moves the question to that chapter's book;
        # a new book without a chapter places it directly in that book; module_id null leaves its chapter.
        book_id = updates.get("book_id")
        if "module_id" in updates:
            module_id = updates["module_id"]
        else:
            module_id = question.module_id if book_id in (None, question.book_id) else None
        if book_id is None and module_id is None:
            book_id = question.book_id
        updates |= _scope(db, book_id, module_id)
    for field, value in updates.items():
        setattr(question, field, value)
    try:
        db.commit()
        db.refresh(question)
        return question
    except IntegrityError as exc:
        db.rollback()
        raise QuestionServiceError(
            400, "Invalid book or chapter, or a related database constraint."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise QuestionServiceError(500, "Could not update question.") from exc


def delete_question(question_id: UUID, db: Session) -> None:
    question = get_question(question_id, db)
    try:
        db.delete(question)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise QuestionServiceError(500, "Could not delete question.") from exc


def create_question_option(
    payload: QuestionOptionCreate, db: Session
) -> QuestionOption:
    get_question(payload.question_id, db)
    option = QuestionOption(**payload.model_dump())
    try:
        db.add(option)
        db.commit()
        db.refresh(option)
        return option
    except IntegrityError as exc:
        db.rollback()
        raise QuestionServiceError(
            400, "Invalid question ID or duplicate option data."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise QuestionServiceError(500, "Could not create question option.") from exc


def get_question_options(question_id: UUID, db: Session) -> list[QuestionOption]:
    get_question(question_id, db)
    statement = (
        select(QuestionOption)
        .where(QuestionOption.question_id == question_id)
        .order_by(QuestionOption.display_order, QuestionOption.id)
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError as exc:
        raise QuestionServiceError(
            500, "Could not retrieve question options."
        ) from exc


def get_question_option(option_id: UUID, db: Session) -> QuestionOption:
    option = db.scalar(
        select(QuestionOption)
        .join(Question, Question.id == QuestionOption.question_id)
        .where(QuestionOption.id == option_id, Question.section == SECTION_PRACTICE)
    )
    if option is None:
        raise QuestionServiceError(404, "Question option not found.")
    return option


def update_question_option(
    option_id: UUID, payload: QuestionOptionUpdate, db: Session
) -> QuestionOption:
    option = get_question_option(option_id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(option, field, value)
    try:
        db.commit()
        db.refresh(option)
        return option
    except (IntegrityError, SQLAlchemyError) as exc:
        db.rollback()
        raise QuestionServiceError(400, "Could not update question option.") from exc


def delete_question_option(option_id: UUID, db: Session) -> None:
    option = get_question_option(option_id, db)
    try:
        db.delete(option)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise QuestionServiceError(
            500, "Could not delete question option."
        ) from exc