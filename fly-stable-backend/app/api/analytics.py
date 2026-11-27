from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_student_user, get_db, Pagination, pagination
from app.models.user import User
from app.services import analytics_service


router = APIRouter(prefix="/api/analytics", tags=["Student Analytics"])


def _filters(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
) -> dict:
    if start_date and end_date and start_date > end_date:
        raise HTTPException(422, "end_date must be on or after start_date.")
    return {
        "start_date": start_date,
        "end_date": end_date,
        "subject_id": subject_id,
        "assessment_type": assessment_type,
        "exam_type": exam_type,
    }


@router.get("/overview")
def overview(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.overview(db, current.id, _filters(
        start_date, end_date, subject_id, assessment_type, exam_type
    ))


@router.get("/score-progression")
def score_progression(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
    page: Pagination = Depends(pagination),
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.score_progression(
        db, current.id, _filters(start_date, end_date, subject_id, assessment_type, exam_type),
        page.limit, page.offset,
    )


@router.get("/skill-blueprint")
def skill_blueprint(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.skill_blueprint(
        db, current.id, _filters(start_date, end_date, subject_id, assessment_type, exam_type)
    )


@router.get("/mission-readiness")
def mission_readiness(
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.mission_readiness(db, current.id)


@router.get("/error-taxonomy")
def error_taxonomy(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.error_taxonomy(
        db, current.id, _filters(start_date, end_date, subject_id, assessment_type, exam_type)
    )


@router.get("/filters")
def filters(
    assessment_type: str | None = None,
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    return analytics_service.filters(db, current.id, assessment_type)


@router.get("/export")
def export(
    start_date: date | None = None,
    end_date: date | None = None,
    subject_id: UUID | None = None,
    assessment_type: str | None = None,
    exam_type: str | None = None,
    current: User = Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    filters = _filters(start_date, end_date, subject_id, assessment_type, exam_type)
    data = analytics_service.export(db, current.id, filters)
    # UUIDs, dates and decimals become JSON strings/numbers, as on the other analytics endpoints.
    response = JSONResponse(content=jsonable_encoder(data))
    response.headers["Content-Disposition"] = f'attachment; filename="fly-stable-analytics-{current.id}.json"'
    return response
