from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.psychometric_answer import PsychometricAnswer
from app.models.psychometric_assessment import PsychometricAssessment
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.psychometric_question import PsychometricQuestion
from app.models.psychometric_result import PsychometricResult
from app.models.user import User
from app.repositories import psychometric_repository as repository
from app.schemas.psychometric import (
    AnswerInput,
    AssessmentCreate,
    AssessmentUpdate,
    PersonalityScoringRules,
    ProviderResultWebhook,
    QuestionCreate,
    ResultResponse,
    StudentResultResponse,
)
from app.services.psychometric_scoring_service import score_multiple_choice, score_personality


class PsychometricServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _commit(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise PsychometricServiceError(
            409, "A conflicting assessment record already exists."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise PsychometricServiceError(500, message) from exc


def _assessment_or_404(
    db: Session, assessment_id: UUID, *, lock: bool = False
) -> PsychometricAssessment:
    assessment = repository.get_assessment(db, assessment_id, lock=lock)
    if assessment is None:
        raise PsychometricServiceError(404, "Assessment not found.")
    return assessment


def _owned_attempt_or_404(
    db: Session, attempt_id: UUID, student_id: UUID, *, lock: bool = False
) -> PsychometricAttempt:
    attempt = repository.get_owned_attempt(db, attempt_id, student_id, lock=lock)
    if attempt is None:
        raise PsychometricServiceError(404, "Assessment attempt not found.")
    return attempt


def create_assessment(
    payload: AssessmentCreate, admin: User, db: Session
) -> PsychometricAssessment:
    if payload.is_published:
        raise PsychometricServiceError(
            422, "Create the assessment as a draft, add questions, then publish it."
        )
    _validate_scoring_mode(payload.assessment_type, payload.provider_key, None)
    assessment = PsychometricAssessment(
        **payload.model_dump(),
        created_by=admin.id,
    )
    db.add(assessment)
    _commit(db, "Could not create assessment.")
    db.refresh(assessment)
    return assessment


def list_assessments(
    db: Session, *, published_only: bool, limit: int, offset: int, assessment_type: str | None = None,
) -> list[PsychometricAssessment]:
    try:
        return repository.list_assessments(
            db, published_only=published_only, limit=limit, offset=offset, assessment_type=assessment_type,
        )
    except SQLAlchemyError as exc:
        raise PsychometricServiceError(500, "Could not retrieve assessments.") from exc


def get_assessment(db: Session, assessment_id: UUID, *, published_only: bool = True) -> PsychometricAssessment:
    assessment = _assessment_or_404(db, assessment_id)
    if published_only and not assessment.is_published:
        raise PsychometricServiceError(404, "Assessment not found.")
    return assessment


def update_assessment(
    assessment_id: UUID, payload: AssessmentUpdate, db: Session
) -> PsychometricAssessment:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    changes = payload.model_dump(exclude_unset=True, mode="json")
    provider_key = changes.get("provider_key", assessment.provider_key)
    rules = changes.get("scoring_rules", assessment.scoring_rules)
    publish = changes.get("is_published", assessment.is_published)
    if assessment.assessment_type == "physics_math" and publish:
        raise PsychometricServiceError(409, "Create a separate Physics or Mathematics assessment to publish it.")
    if publish or changes.keys() & {"provider_key", "scoring_rules"}:
        _validate_scoring_mode(assessment.assessment_type, provider_key, rules)
    if provider_key != assessment.provider_key or (assessment.scoring_rules is not None and rules != assessment.scoring_rules):
        if repository.has_attempts(db, assessment_id):
            raise PsychometricServiceError(
                409, "Scoring configuration cannot change after students start this assessment."
            )
    if publish or (rules is not None and rules != assessment.scoring_rules):
        questions = repository.list_questions(db, assessment_id)
        if rules is not None:
            _validate_rule_questions(PersonalityScoringRules.model_validate(rules), questions)
        if publish:
            _select_questions(
                assessment.assessment_type, provider_key, rules, questions,
                changes.get("total_questions", assessment.total_questions),
            )
    for field, value in changes.items():
        setattr(assessment, field, value)
    _commit(db, "Could not update assessment.")
    db.refresh(assessment)
    return assessment


def delete_assessment(assessment_id: UUID, db: Session) -> None:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    if assessment.is_published:
        raise PsychometricServiceError(
            409, "Unpublish the assessment before deleting it."
        )
    if repository.has_attempts(db, assessment_id):
        raise PsychometricServiceError(
            409, "Assessments with student attempts cannot be deleted."
        )
    db.delete(assessment)
    _commit(db, "Could not delete assessment.")


def _validate_scoring_mode(assessment_type: str, provider_key: str | None, rules: dict | None) -> None:
    if provider_key is not None and not provider_key.strip():
        raise PsychometricServiceError(422, "Provider key cannot be blank.")
    if (provider_key is not None or rules is not None) and assessment_type != "personality":
        raise PsychometricServiceError(422, "Provider and scoring rules apply to Personality assessments.")
    if provider_key is not None and rules is not None:
        raise PsychometricServiceError(422, "Choose either a provider or local Personality scoring rules.")


def _validate_rule_questions(rules: PersonalityScoringRules, questions: list[PsychometricQuestion]) -> None:
    expected = {question.id: {option["key"] for option in question.options} for question in questions}
    configured = {question_id: values.keys() for question_id, values in rules.option_scores.items()}
    if expected != configured:
        raise PsychometricServiceError(422, "Scoring rules must reference each question and option in this assessment.")


def _select_questions(
    assessment_type: str,
    provider_key: str | None,
    rules: dict | None,
    questions: list[PsychometricQuestion],
    total_questions: int | None,
) -> list[PsychometricQuestion]:
    if not questions or (total_questions is not None and len(questions) < total_questions):
        raise PsychometricServiceError(409, "Add enough questions for the configured assessment before publishing or starting.")
    selected = questions[:total_questions]
    if assessment_type != "personality":
        if any(question.correct_option_key is None for question in selected):
            raise PsychometricServiceError(409, "Select a correct answer for every question before publishing.")
        if sum(question.marks for question in selected) > Decimal("999999.99"):
            raise PsychometricServiceError(409, "The total question marks exceed the supported score range.")
    elif provider_key is None and rules is None:
        raise PsychometricServiceError(409, "Configure Personality scoring rules before publishing or starting.")
    return selected


def _ensure_question_bank_editable(assessment: PsychometricAssessment) -> None:
    if assessment.assessment_type == "personality" and assessment.provider_key is None and assessment.is_published:
        raise PsychometricServiceError(409, "Unpublish the Personality assessment before changing its questions.")


def _question_options(
    assessment: PsychometricAssessment, payload: QuestionCreate
) -> tuple[list[dict[str, str]], str | None]:
    options = [
        {
            "key": option.key or chr(ord("A") + index),
            "text": option.text,
        }
        for index, option in enumerate(payload.options)
    ]
    option_keys = [option["key"] for option in options]
    if len(set(option_keys)) != len(option_keys):
        raise PsychometricServiceError(422, "Option keys must be unique.")
    if (
        payload.correct_option_key is not None
        and payload.correct_option_key not in option_keys
    ):
        raise PsychometricServiceError(
            422, "The correct option key must match an option."
        )
    correct_keys = [
        options[index]["key"]
        for index, option in enumerate(payload.options)
        if option.is_correct
    ]
    correct_option_key = payload.correct_option_key
    if correct_keys:
        if correct_option_key is not None and correct_option_key != correct_keys[0]:
            raise PsychometricServiceError(
                422, "Correct option fields must identify the same option."
            )
        correct_option_key = correct_keys[0]
    if assessment.assessment_type == "personality":
        if correct_option_key is not None or payload.marks != 1:
            raise PsychometricServiceError(422, "Personality questions use option scoring rules instead of correct answers or marks.")
    elif correct_option_key is None:
        raise PsychometricServiceError(
            422, "Mark exactly one option as the correct answer."
        )
    return options, correct_option_key


def create_question(
    assessment_id: UUID, payload: QuestionCreate, db: Session
) -> PsychometricQuestion:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    _ensure_question_bank_editable(assessment)
    if assessment.scoring_rules is not None and repository.has_attempts(db, assessment_id):
        raise PsychometricServiceError(409, "Create a new assessment to change a Personality bank already used by students.")
    options, correct_option_key = _question_options(assessment, payload)
    question_order = payload.question_order
    if question_order is None:
        current_max = db.scalar(
            select(func.max(PsychometricQuestion.question_order)).where(
                PsychometricQuestion.assessment_id == assessment_id
            )
        )
        question_order = (current_max + 1) if current_max is not None else 0
    question = PsychometricQuestion(
        assessment_id=assessment_id,
        prompt=payload.prompt.strip(),
        options=options,
        category=payload.category,
        correct_option_key=correct_option_key,
        marks=payload.marks,
        question_order=question_order,
    )
    db.add(question)
    _commit(db, "Could not create assessment question.")
    db.refresh(question)
    return question


def update_question(
    assessment_id: UUID, question_id: UUID, payload: QuestionCreate, db: Session
) -> PsychometricQuestion:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    question = repository.get_question(db, assessment_id, question_id)
    if question is None:
        raise PsychometricServiceError(404, "Assessment question not found.")
    if repository.has_attempts(db, assessment_id):
        raise PsychometricServiceError(
            409, "Questions in assessments with student attempts cannot be edited."
        )
    _ensure_question_bank_editable(assessment)
    options, correct_option_key = _question_options(assessment, payload)
    question.prompt = payload.prompt.strip()
    question.category = payload.category
    question.options = options
    question.correct_option_key = correct_option_key
    if "marks" in payload.model_fields_set:
        question.marks = payload.marks
    if payload.question_order is not None:
        question.question_order = payload.question_order
    _commit(db, "Could not update assessment question.")
    db.refresh(question)
    return question


def delete_question(
    assessment_id: UUID, question_id: UUID, db: Session
) -> None:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    if assessment.is_published:
        raise PsychometricServiceError(
            409, "Unpublish the assessment before deleting questions."
        )
    if repository.has_attempts(db, assessment_id):
        raise PsychometricServiceError(
            409, "Questions in assessments with student attempts cannot be deleted."
        )
    question = repository.get_question(db, assessment_id, question_id)
    if question is None:
        raise PsychometricServiceError(404, "Assessment question not found.")
    db.delete(question)
    _commit(db, "Could not delete assessment question.")


def list_questions(
    assessment_id: UUID, db: Session, *, admin_view: bool = False
) -> list[PsychometricQuestion]:
    get_assessment(db, assessment_id, published_only=not admin_view)
    try:
        return repository.list_questions(db, assessment_id)
    except SQLAlchemyError as exc:
        raise PsychometricServiceError(500, "Could not retrieve questions.") from exc


def _deadline(attempt: PsychometricAttempt) -> datetime:
    started_at = attempt.started_at
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=IST)
    return started_at + timedelta(minutes=attempt.duration_minutes)


def start_attempt(
    assessment_id: UUID, student: User, db: Session
) -> PsychometricAttempt:
    assessment = _assessment_or_404(db, assessment_id, lock=True)
    if not assessment.is_published:
        raise PsychometricServiceError(404, "Assessment not found.")
    # Resume the student's unfinished attempt; the timer keeps running across visits.
    unfinished = db.scalars(
        select(PsychometricAttempt)
        .where(
            PsychometricAttempt.assessment_id == assessment_id,
            PsychometricAttempt.student_id == student.id,
            PsychometricAttempt.status == "in_progress",
        )
        .order_by(PsychometricAttempt.started_at.desc())
        .limit(1)
    ).first()
    if unfinished is not None and datetime.now(IST) <= _deadline(unfinished):
        return unfinished
    questions = _select_questions(
        assessment.assessment_type, assessment.provider_key, assessment.scoring_rules,
        repository.list_questions(db, assessment_id, limit=assessment.total_questions), assessment.total_questions,
    )
    attempt = PsychometricAttempt(
        assessment_id=assessment_id,
        student_id=student.id,
        duration_minutes=assessment.duration_minutes,
        question_ids=[str(question.id) for question in questions],
        status="in_progress",
    )
    db.add(attempt)
    _commit(db, "Could not start assessment.")
    db.refresh(attempt)
    return attempt


def _attempt_question_data(
    attempt: PsychometricAttempt, db: Session
) -> tuple[PsychometricAssessment, list[PsychometricQuestion], dict[UUID, PsychometricAnswer]]:
    assessment = db.get(PsychometricAssessment, attempt.assessment_id)
    if assessment is None:
        raise PsychometricServiceError(404, "Assessment not found.")
    question_rows = repository.list_questions(
        db, attempt.assessment_id, question_ids=[UUID(question_id) for question_id in attempt.question_ids],
    )
    questions_by_id = {str(question.id): question for question in question_rows}
    try:
        questions = [questions_by_id[question_id] for question_id in attempt.question_ids]
    except KeyError as exc:
        raise PsychometricServiceError(
            409, "A question in this assessment attempt is no longer available."
        ) from exc
    answers = db.scalars(
        select(PsychometricAnswer).where(PsychometricAnswer.attempt_id == attempt.id)
    ).all()
    return assessment, questions, {answer.question_id: answer for answer in answers}


def get_attempt(
    attempt_id: UUID, student_id: UUID, db: Session
) -> tuple[PsychometricAttempt, PsychometricAssessment, list[PsychometricQuestion], dict[UUID, PsychometricAnswer]]:
    attempt = _owned_attempt_or_404(db, attempt_id, student_id)
    assessment, questions, answers = _attempt_question_data(attempt, db)
    return attempt, assessment, questions, answers


def save_answers(
    attempt_id: UUID,
    student_id: UUID,
    answers: list[AnswerInput],
    db: Session,
) -> list[PsychometricAnswer]:
    attempt = _owned_attempt_or_404(db, attempt_id, student_id, lock=True)
    if attempt.status != "in_progress":
        raise PsychometricServiceError(409, "This assessment attempt is already submitted.")
    _, questions, existing_answers = _attempt_question_data(attempt, db)
    if datetime.now(IST) > _deadline(attempt):
        raise PsychometricServiceError(409, "The assessment time limit has elapsed.")
    if len({answer.question_id for answer in answers}) != len(answers):
        raise PsychometricServiceError(422, "Each question may appear only once.")
    question_by_id = {question.id: question for question in questions}
    for payload in answers:
        question = question_by_id.get(payload.question_id)
        if question is None:
            raise PsychometricServiceError(422, "A question does not belong to this attempt.")
        if payload.selected_option_key is not None and payload.selected_option_key not in {
            option["key"] for option in question.options
        }:
            raise PsychometricServiceError(422, "The selected option is not valid for this question.")

    persisted: list[PsychometricAnswer] = []
    for payload in answers:
        answer = existing_answers.get(payload.question_id)
        if answer is None:
            answer = PsychometricAnswer(
                attempt_id=attempt.id,
                question_id=payload.question_id,
                selected_option_key=payload.selected_option_key,
            )
            db.add(answer)
        else:
            answer.selected_option_key = payload.selected_option_key
            answer.answered_at = datetime.now(IST)
        persisted.append(answer)
    _commit(db, "Could not save assessment answers.")
    for answer in persisted:
        db.refresh(answer)
    return persisted


def submit_attempt(
    attempt_id: UUID, student_id: UUID, db: Session
) -> tuple[PsychometricAttempt, PsychometricResult]:
    attempt = _owned_attempt_or_404(db, attempt_id, student_id, lock=True)
    existing_result = db.scalar(
        select(PsychometricResult).where(PsychometricResult.attempt_id == attempt.id)
    )
    if attempt.status == "submitted" and existing_result is not None:
        db.commit()
        return attempt, existing_result
    if attempt.status != "in_progress":
        raise PsychometricServiceError(409, "This assessment attempt cannot be submitted.")

    assessment, questions, answers_by_id = _attempt_question_data(attempt, db)
    result = PsychometricResult(
        attempt_id=attempt.id,
        status="pending",
        score=None,
        max_score=None,
        report=None,
    )
    answers = list(answers_by_id.values())
    if assessment.assessment_type != "personality":
        score, max_score, report = score_multiple_choice(questions, answers)
        result.status = "completed"
        result.score = score
        result.max_score = max_score
        result.report = report
    elif assessment.provider_key is None:
        if assessment.scoring_rules is None:
            raise PsychometricServiceError(409, "Configure Personality scoring rules before submitting this attempt.")
        rules = PersonalityScoringRules.model_validate(assessment.scoring_rules)
        result.report = score_personality(rules, questions, answers)
        result.status = "completed"
    attempt.status = "submitted"
    attempt.submitted_at = datetime.now(IST)
    db.add(result)
    _commit(db, "Could not submit assessment.")
    db.refresh(attempt)
    db.refresh(result)
    return attempt, result


def get_result(
    result_id: UUID, student_id: UUID, db: Session, *, assessment_type: str | None = None,
) -> StudentResultResponse:
    row = repository.get_owned_result(db, result_id, student_id, assessment_type)
    if row is None:
        raise PsychometricServiceError(404, "Assessment result not found.")
    result, attempt, stored_type = row
    return student_result_view(result, attempt, stored_type)


def get_history(
    student_id: UUID, db: Session, *, limit: int, offset: int, assessment_type: str | None = None,
):
    return repository.list_student_history(db, student_id, limit=limit, offset=offset, assessment_type=assessment_type)


def get_latest_result(
    db: Session, student_id: UUID, assessment_type: str | None = None,
) -> StudentResultResponse | None:
    row = repository.get_latest_completed_result(db, student_id, assessment_type)
    return student_result_view(*row) if row is not None else None


def student_result_view(
    result: PsychometricResult, attempt: PsychometricAttempt, assessment_type: str,
) -> StudentResultResponse:
    report = result.report or {}
    metrics = {}
    if assessment_type != "personality":
        percentage = report.get("percentage")
        if percentage is None and result.score is not None and result.max_score:
            percentage = (result.score * 100 / result.max_score).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        metrics = {
            "total_questions": report.get("total_questions", len(attempt.question_ids)),
            "correct_answers": report.get("correct_answers"),
            "incorrect_answers": report.get("incorrect_answers"),
            "unanswered_questions": report.get("unanswered_questions"),
            "total_marks": result.max_score,
            "marks_obtained": result.score,
            "percentage": percentage,
        }
    elif result.status == "completed" and (result.provider_result_id or report.get("score_type") != "raw"):
        personality_results = report.get("personality_results")
        overall_result = report.get("overall_result")
        metrics["personality_results"] = personality_results if isinstance(personality_results, dict) else (report or None)
        if isinstance(overall_result, dict):
            metrics["overall_result"] = overall_result
        elif result.score is not None or result.max_score is not None:
            metrics["overall_result"] = {"score": result.score, "max_score": result.max_score}
    return StudentResultResponse(
        **ResultResponse.model_validate(result).model_dump(),
        student_id=attempt.student_id,
        assessment_id=attempt.assessment_id,
        assessment_type=assessment_type,
        attempt_date=attempt.started_at,
        completion_status=result.status,
        **metrics,
    )


def process_provider_result(
    payload: ProviderResultWebhook, db: Session
) -> PsychometricResult:
    attempt = db.get(PsychometricAttempt, payload.attempt_id)
    if attempt is None:
        raise PsychometricServiceError(404, "Assessment attempt not found.")
    assessment = db.get(PsychometricAssessment, attempt.assessment_id)
    if (
        assessment is None
        or assessment.assessment_type != "personality"
        or assessment.provider_key != payload.provider_key
    ):
        raise PsychometricServiceError(404, "Personality provider attempt not found.")
    if attempt.status != "submitted":
        raise PsychometricServiceError(409, "The assessment attempt has not been submitted.")
    if payload.score is not None and payload.score < 0:
        raise PsychometricServiceError(422, "Provider scores cannot be negative.")
    if payload.max_score is not None and payload.max_score < 0:
        raise PsychometricServiceError(422, "Provider maximum scores cannot be negative.")
    if (
        payload.score is not None
        and payload.max_score is not None
        and payload.score > payload.max_score
    ):
        raise PsychometricServiceError(422, "Provider score cannot exceed the maximum score.")

    result = db.scalar(
        select(PsychometricResult)
        .where(PsychometricResult.attempt_id == attempt.id)
        .with_for_update()
    )
    if result is not None and result.provider_result_id is not None:
        if result.provider_result_id == payload.provider_result_id:
            db.commit()
            return result
        raise PsychometricServiceError(409, "A different provider result was already recorded.")
    if result is None or result.status != "pending":
        raise PsychometricServiceError(409, "No pending provider result exists for this attempt.")
    result.status = "completed"
    result.score = payload.score
    result.max_score = payload.max_score
    result.report = payload.report
    result.provider_result_id = payload.provider_result_id
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise PsychometricServiceError(409, "Provider result ID has already been used.") from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise PsychometricServiceError(500, "Could not save provider result.") from exc
    db.refresh(result)
    return result
