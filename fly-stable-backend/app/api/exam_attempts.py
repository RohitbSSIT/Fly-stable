from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_student_user, get_db, pagination
from app.models.user import User
from app.schemas.exam_attempt import (
    AttemptQuestionResponse,
    ExamAnswerCreate,
    ExamAnswerListResponse,
    ExamAnswerResponse,
    ExamAttemptResponse,
    ExamAttemptStart,
    ExamAttemptSubmit,
)
from app.schemas.mock_exam import StudentMockExamResponse
from app.services import exam_attempt_service, mock_exam_service
from app.services.exam_attempt_service import ExamAttemptServiceError
from app.services.mock_exam_service import MockExamServiceError


def _service_call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except (ExamAttemptServiceError, MockExamServiceError) as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc


router = APIRouter(
    prefix="/api/student/mock-exams",
    tags=["Student - Mock Exams"],
)


@router.get("", response_model=list[StudentMockExamResponse])
def list_published_mock_exams(
    subject_id: UUID | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_student_user),
):
    return mock_exam_service.list_published_exams(db, subject_id, page.limit, page.offset)


@router.get("/{exam_id}", response_model=StudentMockExamResponse)
def get_published_mock_exam(
    exam_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_student_user),
):
    return _service_call(mock_exam_service.get_published_exam, exam_id, db)


student_mock_exam_router = router

router = APIRouter(
    prefix="/api/student/exam-attempts",
    tags=["Student - Exam Attempts"],
)


@router.post(
    "/",
    response_model=ExamAttemptResponse,
    status_code=status.HTTP_201_CREATED,
)
def start_exam_attempt(
    payload: ExamAttemptStart,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.start_exam_attempt,
        payload.exam_id,
        current_user,
        db,
    )


@router.get("/", response_model=list[ExamAttemptResponse])
def list_my_exam_attempts(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.list_my_exam_attempts,
        current_user.id,
        db,
        limit=page.limit, offset=page.offset,
    )


@router.get("/{attempt_id}", response_model=ExamAttemptResponse)
def get_my_exam_attempt(
    attempt_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.get_my_exam_attempt,
        attempt_id,
        current_user.id,
        db,
    )


@router.get(
    "/{attempt_id}/questions",
    response_model=list[AttemptQuestionResponse],
)
def get_attempt_questions(
    attempt_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.get_attempt_questions,
        attempt_id,
        current_user.id,
        db,
    )


@router.post("/{attempt_id}/submit", response_model=ExamAttemptResponse)
def submit_exam_attempt(
    attempt_id: UUID,
    payload: ExamAttemptSubmit,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.submit_exam_attempt,
        attempt_id,
        current_user.id,
        payload,
        db,
    )


exam_attempt_router = router

router = APIRouter(
    prefix="/api/student/exam-attempts",
    tags=["Student - Exam Answers"],
)


@router.put(
    "/{attempt_id}/answers",
    response_model=list[ExamAnswerResponse],
)
def save_exam_answers(
    attempt_id: UUID,
    answers: list[ExamAnswerCreate],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _service_call(
        exam_attempt_service.save_exam_answers,
        attempt_id,
        current_user.id,
        answers,
        db,
    )


@router.get(
    "/{attempt_id}/answers",
    response_model=ExamAnswerListResponse,
)
def get_exam_answers(
    attempt_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    answers = _service_call(
        exam_attempt_service.get_exam_answers,
        attempt_id,
        current_user.id,
        db,
    )
    return {"answers": answers}


exam_answer_router = router
router = exam_attempt_router
