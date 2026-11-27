from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_admin_user, get_db, pagination
from app.schemas.mock_exam import (
    MockExamCreate,
    MockExamQuestionCreate,
    MockExamQuestionResponse,
    MockExamQuestionUpdate,
    MockExamResponse,
    MockExamUpdate,
)
from app.services import mock_exam_service
from app.services.mock_exam_service import MockExamServiceError


def _service_call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except MockExamServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc


router = APIRouter(
    prefix="/api/mock-exams",
    tags=["Mock Exams"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.post("", response_model=MockExamResponse, status_code=status.HTTP_201_CREATED)
def create_mock_exam(payload: MockExamCreate, db: Session = Depends(get_db)):
    return _service_call(mock_exam_service.create_mock_exam, payload, db)


@router.get("", response_model=list[MockExamResponse])
def get_mock_exams(
    subject_id: UUID | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return _service_call(mock_exam_service.get_mock_exams, db, subject_id, limit=page.limit, offset=page.offset)


@router.get("/{exam_id}", response_model=MockExamResponse)
def get_mock_exam(exam_id: UUID, db: Session = Depends(get_db)):
    return _service_call(mock_exam_service.get_mock_exam, exam_id, db)


@router.patch("/{exam_id}", response_model=MockExamResponse)
def update_mock_exam(
    exam_id: UUID,
    payload: MockExamUpdate,
    db: Session = Depends(get_db),
):
    return _service_call(mock_exam_service.update_mock_exam, exam_id, payload, db)


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_mock_exam(exam_id: UUID, db: Session = Depends(get_db)):
    _service_call(mock_exam_service.delete_mock_exam, exam_id, db)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


mock_exams_router = router

router = APIRouter(
    prefix="/api/mock-exam-questions",
    tags=["Mock Exam Questions"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.post(
    "",
    response_model=MockExamQuestionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_mock_exam_question(
    payload: MockExamQuestionCreate,
    db: Session = Depends(get_db),
):
    return _service_call(
        mock_exam_service.create_mock_exam_question, payload, db
    )


@router.get(
    "/exam/{exam_id}",
    response_model=list[MockExamQuestionResponse],
)
def get_mock_exam_questions(
    exam_id: UUID,
    db: Session = Depends(get_db),
):
    return _service_call(mock_exam_service.get_mock_exam_questions, exam_id, db)


@router.patch(
    "/exam/{exam_id}/question/{question_id}",
    response_model=MockExamQuestionResponse,
)
def update_mock_exam_question_order(
    exam_id: UUID,
    question_id: UUID,
    payload: MockExamQuestionUpdate,
    db: Session = Depends(get_db),
):
    return _service_call(
        mock_exam_service.update_mock_exam_question_order,
        exam_id,
        question_id,
        payload,
        db,
    )


@router.delete(
    "/exam/{exam_id}/question/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_mock_exam_question(
    exam_id: UUID,
    question_id: UUID,
    db: Session = Depends(get_db),
):
    _service_call(
        mock_exam_service.remove_mock_exam_question,
        exam_id,
        question_id,
        db,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


mock_exam_question_router = router
router = mock_exams_router
