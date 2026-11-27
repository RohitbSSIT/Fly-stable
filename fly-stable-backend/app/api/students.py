from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_student_user, get_current_user, get_db, pagination
from app.models.student_profile import StudentProfile
from app.models.user import User
from app.schemas.student import (
    StudentProfileCreate,
    StudentProfileResponse,
    StudentProfileUpdate,
)
from app.schemas.student_dashboard import (
    ContinueLearning,
    DashboardOverview,
    DashboardPerformance,
    RecentMockExam,
    SyllabusProgress,
    UpcomingExam,
)
from app.services import student_dashboard_service

router = APIRouter(prefix="/api/students", tags=["Students"])

DashboardStudent = Annotated[User, Depends(get_current_student_user)]
Database = Annotated[Session, Depends(get_db)]
Page = Annotated[Pagination, Depends(pagination)]


@router.get("/dashboard/overview", response_model=DashboardOverview)
def dashboard_overview(student: DashboardStudent, db: Database):
    return student_dashboard_service.overview(db, student)


@router.get("/dashboard/continue-learning", response_model=ContinueLearning | None)
def dashboard_continue_learning(student: DashboardStudent, db: Database):
    return student_dashboard_service.continue_learning(db, student.id)


@router.get("/dashboard/syllabus-progress", response_model=list[SyllabusProgress])
def dashboard_syllabus_progress(student: DashboardStudent, db: Database):
    return student_dashboard_service.syllabus_progress(db, student.id)


@router.get("/dashboard/recent-mock-exams", response_model=list[RecentMockExam])
def dashboard_recent_mock_exams(student: DashboardStudent, db: Database, page: Page):
    return student_dashboard_service.recent_mock_exams(db, student.id, page.limit, page.offset)


@router.get(
    "/dashboard/upcoming-exams",
    response_model=list[UpcomingExam],
    dependencies=[Depends(get_current_student_user)],
)
def dashboard_upcoming_exams(db: Database, page: Page):
    return student_dashboard_service.upcoming_exams(db, page.limit, page.offset)


@router.get("/dashboard/performance", response_model=DashboardPerformance)
def dashboard_performance(student: DashboardStudent, db: Database):
    return student_dashboard_service.performance(db, student.id)


def _ensure_profile_access(user_id: UUID, current_user: User) -> None:
    if current_user.id != user_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access to this profile is denied.")


@router.post(
    "/{user_id}/profile",
    response_model=StudentProfileResponse,
    status_code=201,
)
def create_student_profile(
    user_id: UUID,
    profile_data: StudentProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    _ensure_profile_access(user_id, current_user)
    existing_profile = db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == user_id)
    )
    if existing_profile is not None:
        raise HTTPException(status_code=409, detail="Student profile already exists.")

    profile = StudentProfile(user_id=user_id, **profile_data.model_dump())
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


@router.get("/{user_id}/profile", response_model=StudentProfileResponse)
def get_student_profile(
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _ensure_profile_access(user_id, current_user)
    profile = db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == user_id)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found.")
    return profile


@router.put("/{user_id}/profile", response_model=StudentProfileResponse)
def update_student_profile(
    user_id: UUID,
    profile_data: StudentProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    _ensure_profile_access(user_id, current_user)
    profile = db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == user_id)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found.")

    for field, value in profile_data.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile
