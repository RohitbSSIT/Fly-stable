from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_admin_user, get_db, pagination
from app.schemas.question import (
    QuestionCreate,
    QuestionOptionCreate,
    QuestionOptionResponse,
    QuestionOptionUpdate,
    QuestionResponse,
    QuestionUpdate,
)
from app.services import question_service
from app.services.question_service import QuestionServiceError


def _service_call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except QuestionServiceError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc


router = APIRouter(
    prefix="/api/questions",
    tags=["Questions"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.post("", response_model=QuestionResponse, status_code=status.HTTP_201_CREATED)
def create_question(payload: QuestionCreate, db: Session = Depends(get_db)):
    return _service_call(question_service.create_question, payload, db)


@router.get("", response_model=list[QuestionResponse])
def get_questions(
    module_id: UUID | None = None,
    book_id: UUID | None = None,
    without_chapter: bool = False,
    difficulty: str | None = None,
    category: str | None = None,
    is_free: bool | None = None,
    is_active: bool | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return _service_call(
        question_service.get_questions,
        db,
        module_id,
        difficulty,
        category,
        is_free,
        is_active,
        limit=page.limit, offset=page.offset,
        book_id=book_id, without_chapter=without_chapter,
    )


@router.get("/{question_id}", response_model=QuestionResponse)
def get_question(question_id: UUID, db: Session = Depends(get_db)):
    return _service_call(question_service.get_question, question_id, db)


@router.patch("/{question_id}", response_model=QuestionResponse)
def update_question(
    question_id: UUID,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
):
    return _service_call(question_service.update_question, question_id, payload, db)


@router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(question_id: UUID, db: Session = Depends(get_db)):
    _service_call(question_service.delete_question, question_id, db)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


questions_router = router

router = APIRouter(
    prefix="/api/question-options",
    tags=["Question Options"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.post(
    "", response_model=QuestionOptionResponse, status_code=status.HTTP_201_CREATED
)
def create_question_option(
    payload: QuestionOptionCreate,
    db: Session = Depends(get_db),
):
    return _service_call(question_service.create_question_option, payload, db)


@router.get("", response_model=list[QuestionOptionResponse])
def get_question_options(
    question_id: UUID,
    db: Session = Depends(get_db),
):
    return _service_call(question_service.get_question_options, question_id, db)


@router.get("/{option_id}", response_model=QuestionOptionResponse)
def get_question_option(option_id: UUID, db: Session = Depends(get_db)):
    return _service_call(question_service.get_question_option, option_id, db)


@router.patch("/{option_id}", response_model=QuestionOptionResponse)
def update_question_option(
    option_id: UUID,
    payload: QuestionOptionUpdate,
    db: Session = Depends(get_db),
):
    return _service_call(
        question_service.update_question_option, option_id, payload, db
    )


@router.delete("/{option_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question_option(option_id: UUID, db: Session = Depends(get_db)):
    _service_call(question_service.delete_question_option, option_id, db)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


question_options_router = router
router = questions_router
