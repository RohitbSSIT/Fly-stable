"""Subject-wise mock exams: student exam flow and the admin configuration / question bank."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_admin_user, get_current_student_user, get_db, pagination
from app.models.user import User
from app.schemas.subject_mock_exam import (
    MockExamAdminQuestion,
    MockExamAdminQuestionList,
    MockExamAnswer,
    MockExamAnswerResponse,
    MockExamAttemptResponse,
    MockExamBookOption,
    MockExamConfigurationResponse,
    MockExamConfigurationUpdate,
    MockExamPaperQuestion,
    MockExamQuestionDeleteResponse,
    MockExamQuestionInput,
    MockExamReviewQuestion,
    MockExamStart,
    MockExamSubjectResponse,
    MockExamSubmit,
)
from app.services import subject_mock_exam_service as service
from app.services.subject_mock_exam_service import MockExamError


def _call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except MockExamError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


router = APIRouter(prefix="/api/student/subject-mock-exams", tags=["Student - Subject Mock Exams"])


@router.get("/subjects", response_model=list[MockExamSubjectResponse])
def list_subjects(db: Session = Depends(get_db), _: User = Depends(get_current_student_user)):
    """Subjects with an active mock exam, their settings and how many questions are ready."""
    return service.list_exam_subjects(db)


@router.get("/subjects/{subject_id}", response_model=MockExamSubjectResponse)
def get_subject(subject_id: UUID, db: Session = Depends(get_db), _: User = Depends(get_current_student_user)):
    """One subject's exam configuration (question count, time limit, books for per-book subjects)."""
    return _call(service.get_exam_subject, db, subject_id)


@router.get("/subjects/{subject_id}/books", response_model=list[MockExamBookOption])
def list_books(subject_id: UUID, db: Session = Depends(get_db), _: User = Depends(get_current_student_user)):
    """The books a per-book subject (Technical Subject) can be examined on."""
    return _call(service.get_exam_subject, db, subject_id)["books"]


@router.post("/attempts", response_model=MockExamAttemptResponse, status_code=status.HTTP_201_CREATED)
def start_attempt(
    payload: MockExamStart,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_student_user),
):
    """Start an exam with a new random question set (201), or resume the same running exam (200)."""
    attempt, created = _call(service.start_attempt, db, user, payload.subject_id, payload.book_id)
    if not created:
        response.status_code = status.HTTP_200_OK
    return service.attempt_view(db, attempt)


@router.get("/attempts", response_model=list[MockExamAttemptResponse])
def list_attempts(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_student_user),
):
    """The student's mock exam history, newest first."""
    return _call(service.list_history, db, user.id, page.limit, page.offset)


@router.get("/attempts/active", response_model=MockExamAttemptResponse | None)
def get_active_attempt(db: Session = Depends(get_db), user: User = Depends(get_current_student_user)):
    """The running exam, or null."""
    attempt = _call(service.get_active_attempt, db, user.id)
    return service.attempt_view(db, attempt) if attempt else None


@router.get("/attempts/{attempt_id}", response_model=MockExamAttemptResponse)
def get_attempt(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_student_user)):
    return service.attempt_view(db, _call(service.get_attempt, db, user.id, attempt_id))


@router.get("/attempts/{attempt_id}/questions", response_model=list[MockExamPaperQuestion])
def get_questions(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_student_user)):
    """The running exam's questions with the saved answers; no answer key."""
    return _call(service.get_paper, db, user.id, attempt_id)


@router.put("/attempts/{attempt_id}/answers", response_model=list[MockExamAnswerResponse])
def save_answers(
    attempt_id: UUID,
    answers: list[MockExamAnswer],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_student_user),
):
    """Save or change answers (selected_option_id null clears one) while time remains."""
    if len(answers) > 500:
        raise HTTPException(status_code=422, detail="Too many answers in one request.")
    return _call(service.save_answers, db, user.id, attempt_id, answers)


@router.post("/attempts/{attempt_id}/submit", response_model=MockExamAttemptResponse)
def submit_attempt(
    attempt_id: UUID,
    payload: MockExamSubmit,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_student_user),
):
    """Finish the exam (once). Unsaved answers can be sent along while time remains."""
    attempt = _call(service.submit_attempt, db, user.id, attempt_id, payload.answers)
    return service.attempt_view(db, attempt)


@router.get("/attempts/{attempt_id}/result", response_model=MockExamAttemptResponse)
def get_result(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_student_user)):
    """The score of a finished exam."""
    return _call(service.get_result, db, user.id, attempt_id)


@router.get("/attempts/{attempt_id}/review", response_model=list[MockExamReviewQuestion])
def get_review(attempt_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_student_user)):
    """Every question of a finished exam with the student's answer, the answer key and explanation."""
    return _call(service.get_review, db, user.id, attempt_id)


student_router = router

router = APIRouter(
    prefix="/api/admin/subject-mock-exams",
    tags=["Admin - Subject Mock Exams"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.get("/configurations", response_model=list[MockExamConfigurationResponse])
def list_configurations(db: Session = Depends(get_db)):
    """Every subject's exam configuration (or defaults) and question bank size per book."""
    return service.list_configurations(db)


@router.put("/configurations/{subject_id}", response_model=MockExamConfigurationResponse)
def save_configuration(
    subject_id: UUID,
    payload: MockExamConfigurationUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """Set question count, time limit, pass mark, per-book scope and on/off. Running exams keep theirs."""
    return _call(service.save_configuration, db, admin, subject_id, payload)


@router.get("/questions", response_model=MockExamAdminQuestionList)
def list_questions(
    subject_id: UUID | None = None,
    book_id: UUID | None = None,
    module_id: UUID | None = None,
    search: str | None = Query(default=None, max_length=200),
    is_active: bool | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    """Questions filtered by subject, book, chapter, text and status, with options and answer key."""
    return _call(
        service.list_bank_questions,
        db,
        subject_id=subject_id,
        book_id=book_id,
        module_id=module_id,
        search=search,
        is_active=is_active,
        limit=page.limit,
        offset=page.offset,
    )


@router.post("/questions", response_model=MockExamAdminQuestion, status_code=status.HTTP_201_CREATED)
def create_question(
    payload: MockExamQuestionInput,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    return _call(service.create_bank_question, db, admin, payload)


@router.get("/questions/{question_id}", response_model=MockExamAdminQuestion)
def get_question(question_id: UUID, db: Session = Depends(get_db)):
    return _call(service.get_bank_question, db, question_id)


@router.put("/questions/{question_id}", response_model=MockExamAdminQuestion)
def update_question(
    question_id: UUID,
    payload: MockExamQuestionInput,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    return _call(service.update_bank_question, db, admin, question_id, payload)


@router.delete("/questions/{question_id}", response_model=MockExamQuestionDeleteResponse)
def delete_question(question_id: UUID, db: Session = Depends(get_db)):
    """Delete a question; one used in exam results is deactivated instead, keeping those results."""
    return _call(service.delete_bank_question, db, question_id)


admin_router = router
