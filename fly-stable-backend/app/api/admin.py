from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_admin_user, get_current_super_admin, get_db, pagination
from app.models.admin_user import AdminUser
from app.models.student_profile import StudentProfile
from app.models.user import User
from app.schemas.admin import (
    AccountStatus,
    AdminOverviewResponse,
    AdminStudentDetails,
    AdminStudentDirectoryItem,
    AdminStudentExamResult,
    AdminStudentLearning,
    AdminStudentMentorship,
    AdminStudentPsychometricAttempt,
    AdminStudentResponse,
    AdminStudentSubscriptions,
    AnalyticsGranularity,
    AssessmentActivity,
    SortOrder,
    StudentSort,
    StudentStatusUpdate,
    StudentRentalStatus,
    SubscriptionStatus,
)
from app.schemas.rental import RentalOrderResponse
from app.schemas.psychometric import AssessmentType
from app.schemas.student import StudentApplicationReview, StudentProfileResponse
from app.services import admin_service, student_details_service


router = APIRouter(
    prefix="/api/admin",
    tags=["Admin - Overview and Students"],
    dependencies=[Depends(get_current_admin_user)],
)


@router.get("/overview", response_model=AdminOverviewResponse)
def get_overview(
    start_date: date | None = None, end_date: date | None = None, granularity: AnalyticsGranularity = "day",
    db: Session = Depends(get_db),
):
    return admin_service.overview(db, start_date, end_date, granularity)


@router.get("/tutors/{tutor_id}")
def get_tutor_details(tutor_id: UUID, db: Session = Depends(get_db)):
    tutor = db.get(AdminUser, tutor_id)
    if tutor is None:
        raise HTTPException(status_code=404, detail="Tutor not found.")
    return {
        "tutor_id": tutor.id,
        "full_name": tutor.name,
        "email": tutor.email,
        "phone": tutor.phone,
        "profile_image": None,
        "qualification": None,
        "specialization": None,
        "experience": None,
        "subjects": [],
        "bio": None,
        "availability": [],
        "account_status": tutor.status,
        "created_date": tutor.created_at,
        "mentorship": None,
    }


@router.get("/students", response_model=list[AdminStudentDirectoryItem])
def list_students(
    response: Response,
    search: str | None = Query(default=None, max_length=100),
    account_status: AccountStatus | None = None,
    subscription_status: SubscriptionStatus | None = None,
    rental_status: StudentRentalStatus | None = None,
    assessment_activity: AssessmentActivity | None = None,
    assessment_type: AssessmentType | None = None,
    registered_from: date | None = None,
    registered_to: date | None = None,
    sort_by: StudentSort = "created_at",
    sort_order: SortOrder = "desc",
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    if registered_from and registered_to and registered_from > registered_to:
        raise HTTPException(status_code=422, detail="registered_to must be on or after registered_from.")
    items, total = admin_service.list_students(
        db, search, page.limit, page.offset, account_status=account_status,
        subscription_status=subscription_status, registered_from=registered_from,
        registered_to=registered_to, sort_by=sort_by, sort_order=sort_order,
        rental_status=rental_status, assessment_activity=assessment_activity, assessment_type=assessment_type,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(page.limit)
    response.headers["X-Offset"] = str(page.offset)
    return items


def _student_record(
    student_id: str = Path(max_length=50),
    db: Session = Depends(get_db),
) -> tuple[User, StudentProfile | None]:
    return student_details_service.get_student(db, student_id)


StudentRecord = Annotated[tuple[User, StudentProfile | None], Depends(_student_record)]


@router.get("/students/{student_id}", response_model=AdminStudentDetails)
def get_student_details(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.details(db, *record)


@router.get("/students/{student_id}/rentals", response_model=list[RentalOrderResponse])
def get_student_rentals(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.rentals(db, record[0].id)


@router.get("/students/{student_id}/subscriptions", response_model=AdminStudentSubscriptions)
def get_student_subscriptions(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.subscriptions(db, record[0].id)


@router.get("/students/{student_id}/mock-exams", response_model=list[AdminStudentExamResult])
def get_student_mock_exams(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.mock_exams(db, record[0].id)


@router.get("/students/{student_id}/assessments", response_model=list[AdminStudentPsychometricAttempt])
@router.get("/students/{student_id}/psychometric-tests", response_model=list[AdminStudentPsychometricAttempt])
def get_student_psychometric_tests(
    record: StudentRecord, assessment_type: AssessmentType | None = None, db: Session = Depends(get_db),
):
    return student_details_service.psychometric_tests(db, record[0].id, assessment_type)


@router.get("/students/{student_id}/learning-progress", response_model=AdminStudentLearning)
def get_student_learning_progress(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.learning_progress(db, record[0].id)


@router.get("/students/{student_id}/mentorship", response_model=AdminStudentMentorship)
def get_student_mentorship(record: StudentRecord, db: Session = Depends(get_db)):
    return student_details_service.mentorship(db, record[0].id)


@router.patch(
    "/students/{user_id}/status", response_model=AdminStudentResponse,
    dependencies=[Depends(get_current_super_admin)],
)
def update_student_status(user_id: UUID, payload: StudentStatusUpdate, db: Session = Depends(get_db)):
    return admin_service.set_student_status(db, user_id, payload.status)


@router.patch(
    "/students/{user_id}/application", response_model=StudentProfileResponse,
    dependencies=[Depends(get_current_super_admin)],
)
def review_student_application(
    user_id: UUID, payload: StudentApplicationReview,
    admin: AdminUser = Depends(get_current_admin_user), db: Session = Depends(get_db),
):
    return admin_service.review_student_application(db, user_id, admin.id, payload.status)
