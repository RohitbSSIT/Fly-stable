from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import (
    Pagination,
    get_current_admin_user,
    get_current_student_user,
    get_db,
    pagination,
)
from app.core.config import settings
from app.integrations.psychometric_provider import PsychometricProvider
from app.models.user import User
from app.schemas.psychometric import (
    ASSESSMENT_TYPES,
    AdminAssessmentResponse,
    AnswerInput,
    AnswerResponse,
    AssessmentHistoryItem,
    AssessmentCreate,
    AssessmentResponse,
    AssessmentStart,
    AssessmentStatus,
    AssessmentType,
    AssessmentUpdate,
    AttemptResponse,
    AttemptSummary,
    ProviderResultWebhook,
    QuestionCreate,
    QuestionResponse,
    ResultResponse,
    StudentQuestionResponse,
    StudentResultResponse,
)
from app.services import psychometric_service
from app.services.psychometric_service import PsychometricServiceError


def _service_call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except PsychometricServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


def _attempt_response(attempt, assessment, questions, answers) -> AttemptResponse:
    return AttemptResponse(
        id=attempt.id,
        assessment_id=assessment.id,
        assessment_title=assessment.title,
        assessment_type=assessment.assessment_type,
        duration_minutes=attempt.duration_minutes,
        status=attempt.status,
        started_at=attempt.started_at,
        submitted_at=attempt.submitted_at,
        total_questions=len(questions),
        questions=[
            StudentQuestionResponse(
                id=question.id,
                prompt=question.prompt,
                options=question.options,
                category=question.category,
                question_order=question.question_order,
                marks=question.marks if assessment.assessment_type != "personality" else None,
                selected_option_key=(
                    answers[question.id].selected_option_key
                    if question.id in answers
                    else None
                ),
            )
            for question in questions
        ],
    )


admin_router = APIRouter(
    prefix="/api/admin/psychometric/assessments",
    tags=["Admin - Psychometric Assessments"],
    dependencies=[Depends(get_current_admin_user)],
)


@admin_router.post("", response_model=AdminAssessmentResponse, status_code=status.HTTP_201_CREATED)
def create_assessment(
    payload: AssessmentCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin_user),
):
    return _service_call(
        psychometric_service.create_assessment, payload, current_admin, db
    )


@admin_router.get("", response_model=list[AdminAssessmentResponse])
def list_all_assessments(
    assessment_type: AssessmentType | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return _service_call(
        psychometric_service.list_assessments,
        db,
        published_only=False,
        limit=page.limit,
        offset=page.offset,
        assessment_type=assessment_type,
    )


@admin_router.get("/{assessment_id}", response_model=AdminAssessmentResponse)
def get_admin_assessment(assessment_id: UUID, db: Session = Depends(get_db)):
    return _service_call(psychometric_service.get_assessment, db, assessment_id, published_only=False)


@admin_router.put("/{assessment_id}", response_model=AdminAssessmentResponse)
@admin_router.patch("/{assessment_id}", response_model=AdminAssessmentResponse)
def update_assessment(
    assessment_id: UUID,
    payload: AssessmentUpdate,
    db: Session = Depends(get_db),
):
    return _service_call(
        psychometric_service.update_assessment, assessment_id, payload, db
    )


@admin_router.delete("/{assessment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assessment(assessment_id: UUID, db: Session = Depends(get_db)):
    _service_call(psychometric_service.delete_assessment, assessment_id, db)


@admin_router.post(
    "/{assessment_id}/questions",
    response_model=QuestionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_question(
    assessment_id: UUID,
    payload: QuestionCreate,
    db: Session = Depends(get_db),
):
    return _service_call(
        psychometric_service.create_question, assessment_id, payload, db
    )


@admin_router.get("/{assessment_id}/questions", response_model=list[QuestionResponse])
def list_admin_questions(assessment_id: UUID, db: Session = Depends(get_db)):
    return _service_call(
        psychometric_service.list_questions, assessment_id, db, admin_view=True
    )


@admin_router.put("/{assessment_id}/questions/{question_id}", response_model=QuestionResponse)
def update_assessment_question(
    assessment_id: UUID,
    question_id: UUID,
    payload: QuestionCreate,
    db: Session = Depends(get_db),
):
    return _service_call(
        psychometric_service.update_question, assessment_id, question_id, payload, db
    )


@admin_router.delete(
    "/{assessment_id}/questions/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_assessment_question(
    assessment_id: UUID,
    question_id: UUID,
    db: Session = Depends(get_db),
):
    _service_call(
        psychometric_service.delete_question, assessment_id, question_id, db
    )


student_router = APIRouter(
    prefix="/api/psychometric",
    tags=["Student - Psychometric Assessments"],
    dependencies=[Depends(get_current_student_user)],
)


@student_router.get("/assessment-types", response_model=list[AssessmentType])
def list_assessment_types():
    return ASSESSMENT_TYPES


@student_router.get("/assessments", response_model=list[AssessmentResponse])
def list_published_assessments(
    assessment_type: AssessmentType | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return _service_call(
        psychometric_service.list_assessments,
        db,
        published_only=True,
        limit=page.limit,
        offset=page.offset,
        assessment_type=assessment_type,
    )


@student_router.get("/assessments/{assessment_id}", response_model=AssessmentResponse)
def get_published_assessment(assessment_id: UUID, db: Session = Depends(get_db)):
    return _service_call(psychometric_service.get_assessment, db, assessment_id)


@student_router.post(
    "/start", response_model=AttemptResponse, status_code=status.HTTP_201_CREATED
)
def start_assessment(
    payload: AssessmentStart,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    attempt = _service_call(
        psychometric_service.start_attempt, payload.assessment_id, current_student, db
    )
    _, assessment, questions, answers = _service_call(
        psychometric_service.get_attempt, attempt.id, current_student.id, db
    )
    return _attempt_response(attempt, assessment, questions, answers)


@student_router.get("/attempts/{attempt_id}", response_model=AttemptResponse)
def get_assessment_attempt(
    attempt_id: UUID,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    attempt, assessment, questions, answers = _service_call(
        psychometric_service.get_attempt, attempt_id, current_student.id, db
    )
    return _attempt_response(attempt, assessment, questions, answers)


@student_router.put(
    "/attempts/{attempt_id}/answers", response_model=list[AnswerResponse]
)
def save_assessment_answers(
    attempt_id: UUID,
    answers: list[AnswerInput],
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    return _service_call(
        psychometric_service.save_answers,
        attempt_id,
        current_student.id,
        answers,
        db,
    )


@student_router.post(
    "/attempts/{attempt_id}/submit", response_model=StudentResultResponse
)
def submit_assessment(
    attempt_id: UUID,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    _, result = _service_call(
        psychometric_service.submit_attempt, attempt_id, current_student.id, db
    )
    return _service_call(psychometric_service.get_result, result.id, current_student.id, db)


@student_router.get(
    "/results/latest", response_model=StudentResultResponse | None, response_model_exclude_none=True
)
def get_latest_assessment_result(
    assessment_type: AssessmentType | None = None,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    return psychometric_service.get_latest_result(db, current_student.id, assessment_type)


@student_router.get("/results/{result_id}", response_model=StudentResultResponse)
def get_assessment_result(
    result_id: UUID,
    assessment_type: AssessmentType | None = None,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    return _service_call(
        psychometric_service.get_result, result_id, current_student.id, db, assessment_type=assessment_type,
    )


def _attempt_summary(attempt, title, assessment_type) -> AttemptSummary:
    return AttemptSummary(
        id=attempt.id,
        assessment_id=attempt.assessment_id,
        assessment_type=assessment_type,
        assessment_title=title,
        status=attempt.status,
        started_at=attempt.started_at,
        submitted_at=attempt.submitted_at,
    )


@student_router.get("/status", response_model=AssessmentStatus | None)
def get_assessment_status(
    assessment_type: AssessmentType | None = None,
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    history = psychometric_service.get_history(
        current_student.id, db, limit=1, offset=0, assessment_type=assessment_type,
    )
    if not history:
        return None
    attempt, title, stored_type, result = history[0]
    return AssessmentStatus(
        attempt=_attempt_summary(attempt, title, stored_type),
        result_id=result.id if result else None,
        result_status=result.status if result else None,
    )


@student_router.get("/history", response_model=list[AssessmentHistoryItem])
def assessment_history(
    assessment_type: AssessmentType | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_student: User = Depends(get_current_student_user),
):
    history = _service_call(
        psychometric_service.get_history,
        current_student.id,
        db,
        limit=page.limit,
        offset=page.offset,
        assessment_type=assessment_type,
    )
    return [
        {
            "attempt": _attempt_summary(attempt, title, stored_type),
            "result": psychometric_service.student_result_view(result, attempt, stored_type) if result else None,
        }
        for attempt, title, stored_type, result in history
    ]


provider_router = APIRouter(
    prefix="/api/psychometric",
    tags=["Psychometric Provider"],
)


@provider_router.post("/webhook", response_model=ResultResponse)
async def provider_result_webhook(
    request: Request,
    x_psychometric_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    body = await request.body()
    if not PsychometricProvider.verify_webhook_signature(
        body, x_psychometric_signature, settings.PSYCHOMETRIC_WEBHOOK_SECRET
    ):
        raise HTTPException(status_code=401, detail="Invalid provider signature.")
    try:
        payload = ProviderResultWebhook.model_validate_json(body)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc
    return _service_call(
        psychometric_service.process_provider_result, payload, db
    )
