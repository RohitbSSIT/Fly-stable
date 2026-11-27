from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.psychometric_assessment import PsychometricAssessment
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.psychometric_question import PsychometricQuestion
from app.models.psychometric_result import PsychometricResult


def get_assessment(
    db: Session, assessment_id: UUID, *, lock: bool = False
) -> PsychometricAssessment | None:
    return db.get(PsychometricAssessment, assessment_id, with_for_update=lock)


def list_assessments(
    db: Session, *, published_only: bool, limit: int, offset: int, assessment_type: str | None = None,
) -> list[PsychometricAssessment]:
    statement = select(PsychometricAssessment).order_by(
        PsychometricAssessment.created_at.desc(), PsychometricAssessment.id,
    )
    statement = statement.where(PsychometricAssessment.assessment_type != "physics_math")
    if published_only:
        statement = statement.where(PsychometricAssessment.is_published.is_(True))
    if assessment_type is not None:
        statement = statement.where(PsychometricAssessment.assessment_type == assessment_type)
    return list(db.scalars(statement.limit(limit).offset(offset)).all())


def list_questions(
    db: Session, assessment_id: UUID, *, limit: int | None = None, question_ids: list[UUID] | None = None,
) -> list[PsychometricQuestion]:
    statement = select(PsychometricQuestion).where(PsychometricQuestion.assessment_id == assessment_id)
    if question_ids is not None:
        statement = statement.where(PsychometricQuestion.id.in_(question_ids))
    return list(
        db.scalars(statement.order_by(PsychometricQuestion.question_order).limit(limit)).all()
    )


def get_question(
    db: Session, assessment_id: UUID, question_id: UUID
) -> PsychometricQuestion | None:
    return db.scalar(
        select(PsychometricQuestion).where(
            PsychometricQuestion.id == question_id,
            PsychometricQuestion.assessment_id == assessment_id,
        )
    )


def has_attempts(db: Session, assessment_id: UUID) -> bool:
    attempt_id = db.scalar(
        select(PsychometricAttempt.id)
        .where(PsychometricAttempt.assessment_id == assessment_id)
        .limit(1)
    )
    return attempt_id is not None


def get_owned_attempt(
    db: Session, attempt_id: UUID, student_id: UUID, *, lock: bool = False
) -> PsychometricAttempt | None:
    statement = select(PsychometricAttempt).where(
        PsychometricAttempt.id == attempt_id,
        PsychometricAttempt.student_id == student_id,
    )
    if lock:
        statement = statement.with_for_update()
    return db.scalar(statement)


def list_student_history(
    db: Session, student_id: UUID, *, limit: int | None = None, offset: int = 0, assessment_type: str | None = None,
):
    statement = (
        select(PsychometricAttempt, PsychometricAssessment.title, PsychometricAssessment.assessment_type, PsychometricResult)
        .select_from(PsychometricAttempt)
        .join(PsychometricAssessment, PsychometricAssessment.id == PsychometricAttempt.assessment_id)
        .outerjoin(PsychometricResult, PsychometricResult.attempt_id == PsychometricAttempt.id)
        .where(PsychometricAttempt.student_id == student_id)
    )
    if assessment_type is not None:
        statement = statement.where(PsychometricAssessment.assessment_type == assessment_type)
    return db.execute(
        statement.order_by(PsychometricAttempt.created_at.desc(), PsychometricAttempt.id).limit(limit).offset(offset)
    ).all()


def _student_results(student_id: UUID, assessment_type: str | None):
    statement = (
        select(PsychometricResult, PsychometricAttempt, PsychometricAssessment.assessment_type)
        .select_from(PsychometricResult)
        .join(PsychometricAttempt, PsychometricAttempt.id == PsychometricResult.attempt_id)
        .join(PsychometricAssessment, PsychometricAssessment.id == PsychometricAttempt.assessment_id)
        .where(PsychometricAttempt.student_id == student_id)
    )
    if assessment_type is not None:
        statement = statement.where(PsychometricAssessment.assessment_type == assessment_type)
    return statement


def get_owned_result(
    db: Session, result_id: UUID, student_id: UUID, assessment_type: str | None = None,
):
    statement = _student_results(student_id, assessment_type).where(PsychometricResult.id == result_id)
    return db.execute(statement).one_or_none()


def get_latest_completed_result(db: Session, student_id: UUID, assessment_type: str | None = None):
    statement = (
        _student_results(student_id, assessment_type)
        .where(PsychometricResult.status == "completed")
        .order_by(PsychometricResult.updated_at.desc(), PsychometricResult.id)
        .limit(1)
    )
    return db.execute(statement).one_or_none()
