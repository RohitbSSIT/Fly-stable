from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_student_user, get_db, pagination
from app.models.user import User
from app.schemas.practice import (
    PracticeAnswerCreate,
    PracticeAnswerResponse,
    PerformanceResponse,
    PracticeFeedbackResponse,
    PracticeQuestionResponse,
    PracticeSummaryResponse,
    StudyProgressResponse,
    StudyProgressUpdate,
)
from app.services import practice_service
from app.services.rate_limit import PRACTICE_ANSWER, per_user


router = APIRouter(prefix="/api/student", tags=["Student - Practice and Progress"])


@router.get("/modules/{module_id}/practice-questions", response_model=list[PracticeQuestionResponse])
def list_practice_questions(
    module_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.list_practice_questions(db, current_user, module_id, limit, offset)


@router.get("/books/{book_id}/practice-questions", response_model=list[PracticeQuestionResponse])
def list_book_practice_questions(
    book_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    """MCQ Practice questions placed directly in the book (no chapter)."""
    return practice_service.list_book_practice_questions(db, current_user, book_id, limit, offset)


@router.post(
    "/practice-answers",
    response_model=PracticeFeedbackResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(per_user(PRACTICE_ANSWER, get_current_student_user))],
)
def answer_practice_question(
    payload: PracticeAnswerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.answer_question(
        db, current_user, payload.question_id, payload.selected_option_id
    )


@router.get("/practice-answers", response_model=list[PracticeAnswerResponse])
def list_practice_history(
    module_id: UUID | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.list_practice_history(db, current_user, module_id, page.limit, page.offset)


@router.get("/modules/{module_id}/practice-summary", response_model=PracticeSummaryResponse)
def get_practice_summary(
    module_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.practice_summary(db, current_user, module_id)


@router.get("/performance", response_model=PerformanceResponse)
def get_performance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.performance_summary(db, current_user)


@router.put("/modules/{module_id}/progress", response_model=StudyProgressResponse)
def update_study_progress(
    module_id: UUID,
    payload: StudyProgressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.update_progress(db, current_user, module_id, payload.status)


@router.get("/progress", response_model=list[StudyProgressResponse])
def list_study_progress(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return practice_service.list_progress(db, current_user)
