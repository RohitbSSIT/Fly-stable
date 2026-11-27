from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.mock_exam import MockExam
from app.models.mock_exam_question import MockExamQuestion
from app.models.subject import Subject
from app.schemas.mock_exam import (
    MockExamCreate,
    MockExamQuestionCreate,
    MockExamQuestionUpdate,
    MockExamUpdate,
)


class MockExamServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def create_mock_exam(payload: MockExamCreate, db: Session) -> MockExam:
    exam = MockExam(**payload.model_dump())
    try:
        db.add(exam)
        db.commit()
        db.refresh(exam)
        return exam
    except IntegrityError as exc:
        db.rollback()
        raise MockExamServiceError(
            400, "Invalid subject ID or related database constraint."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(500, "Could not create mock exam.") from exc


def get_mock_exams(
    db: Session, subject_id: UUID | None = None, limit: int | None = None, offset: int = 0
) -> list[MockExam]:
    statement = select(MockExam).order_by(MockExam.created_at.desc())
    if subject_id is not None:
        statement = statement.where(MockExam.subject_id == subject_id)
    statement = statement.limit(limit).offset(offset)
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError as exc:
        raise MockExamServiceError(500, "Could not retrieve mock exams.") from exc


def get_mock_exam(exam_id: UUID, db: Session) -> MockExam:
    exam = db.get(MockExam, exam_id)
    if exam is None:
        raise MockExamServiceError(404, "Mock exam not found.")
    return exam


def _published_exams():
    return (
        select(MockExam)
        .join(Subject, Subject.id == MockExam.subject_id)
        .where(MockExam.is_published.is_(True), Subject.is_active.is_(True))
    )


def list_published_exams(
    db: Session, subject_id: UUID | None, limit: int, offset: int
) -> list[MockExam]:
    statement = _published_exams()
    if subject_id is not None:
        statement = statement.where(MockExam.subject_id == subject_id)
    statement = statement.order_by(MockExam.mock_attempt, MockExam.title).limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def get_published_exam(exam_id: UUID, db: Session) -> MockExam:
    exam = db.scalar(_published_exams().where(MockExam.id == exam_id))
    if exam is None:
        raise MockExamServiceError(404, "Mock exam not found.")
    return exam


def update_mock_exam(
    exam_id: UUID, payload: MockExamUpdate, db: Session
) -> MockExam:
    exam = get_mock_exam(exam_id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(exam, field, value)
    try:
        db.commit()
        db.refresh(exam)
        return exam
    except IntegrityError as exc:
        db.rollback()
        raise MockExamServiceError(
            400, "Invalid subject ID or related database constraint."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(500, "Could not update mock exam.") from exc


def delete_mock_exam(exam_id: UUID, db: Session) -> None:
    exam = get_mock_exam(exam_id, db)
    try:
        db.delete(exam)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(500, "Could not delete mock exam.") from exc


def create_mock_exam_question(
    payload: MockExamQuestionCreate, db: Session
) -> MockExamQuestion:
    existing = db.get(
        MockExamQuestion, (payload.exam_id, payload.question_id)
    )
    if existing is not None:
        raise MockExamServiceError(
            409, "Question is already assigned to this mock exam."
        )
    item = MockExamQuestion(**payload.model_dump())
    try:
        db.add(item)
        db.commit()
        db.refresh(item)
        return item
    except IntegrityError as exc:
        db.rollback()
        raise MockExamServiceError(
            400, "Invalid exam ID or question ID, or duplicate assignment."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(
            500, "Could not assign question to mock exam."
        ) from exc


def get_mock_exam_questions(
    exam_id: UUID, db: Session
) -> list[MockExamQuestion]:
    statement = (
        select(MockExamQuestion)
        .where(MockExamQuestion.exam_id == exam_id)
        .order_by(MockExamQuestion.question_order, MockExamQuestion.question_id)
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError as exc:
        raise MockExamServiceError(
            500, "Could not retrieve mock exam questions."
        ) from exc


def update_mock_exam_question_order(
    exam_id: UUID,
    question_id: UUID,
    payload: MockExamQuestionUpdate,
    db: Session,
) -> MockExamQuestion:
    item = db.get(MockExamQuestion, (exam_id, question_id))
    if item is None:
        raise MockExamServiceError(404, "Mock exam question not found.")
    try:
        item.question_order = payload.question_order
        db.commit()
        db.refresh(item)
        return item
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(500, "Could not update question order.") from exc


def remove_mock_exam_question(
    exam_id: UUID, question_id: UUID, db: Session
) -> None:
    item = db.get(MockExamQuestion, (exam_id, question_id))
    if item is None:
        raise MockExamServiceError(404, "Mock exam question not found.")
    try:
        db.delete(item)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise MockExamServiceError(
            500, "Could not remove question from mock exam."
        ) from exc