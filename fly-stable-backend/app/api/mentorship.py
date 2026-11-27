"""Mentorship: purposes with prices and purpose-based session bookings."""

from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import (
    Pagination,
    get_current_admin_user,
    get_current_student_user,
    get_db,
    pagination,
)
from app.models.user import User
from app.schemas.mentorship import (
    AvailabilitySlot,
    BookingWindowResponse,
    MentorshipBookingAdminUpdate,
    MentorshipBookingCreate,
    MentorshipBookingList,
    MentorshipBookingResponse,
    MentorshipPurposeCreate,
    MentorshipPurposeResponse,
    MentorshipPurposeUpdate,
)
from app.services import mentorship_service
from app.services.mentorship_service import MentorshipServiceError

router = APIRouter(tags=["Mentorship"])


def _call(function, *args, **kwargs):
    try:
        return function(*args, **kwargs)
    except MentorshipServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


# ------------------------------------------------------------------ public


@router.get("/api/mentorship/purposes", response_model=list[MentorshipPurposeResponse])
def list_purposes(db: Session = Depends(get_db)):
    """Active purposes students can book."""
    return mentorship_service.list_active_purposes(db)


@router.get("/api/mentorship/booking-window", response_model=BookingWindowResponse)
def get_booking_window():
    return mentorship_service.booking_window()


# ------------------------------------------------------------------ student


@router.get("/api/mentorship/purposes/{purpose_id}/availability", response_model=list[AvailabilitySlot])
def get_availability(
    purpose_id: UUID,
    session_date: date,
    # Kept in the URL for API compatibility; the service only accepts the fixed 60-minute length.
    duration_minutes: int = Query(default=60),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _call(mentorship_service.availability, db, purpose_id, session_date, duration_minutes, current_user.id)


@router.post(
    "/api/mentorship/bookings",
    response_model=MentorshipBookingResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_booking(
    payload: MentorshipBookingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
    idempotency_key: UUID | None = Header(default=None),
):
    return _call(mentorship_service.create_booking, db, current_user, payload, idempotency_key)


@router.get("/api/mentorship/my-bookings", response_model=list[MentorshipBookingResponse])
@router.get("/api/mentorship/bookings/me", response_model=list[MentorshipBookingResponse])
def list_my_bookings(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return mentorship_service.list_my_bookings(db, current_user.id, page.limit, page.offset)


@router.get("/api/mentorship/upcoming-sessions", response_model=list[MentorshipBookingResponse])
def list_upcoming_sessions(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return mentorship_service.list_upcoming_sessions(db, current_user.id, page.limit, page.offset)


@router.get("/api/mentorship/bookings/me/{booking_id}", response_model=MentorshipBookingResponse)
def get_my_booking(
    booking_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _call(mentorship_service.get_my_booking, db, current_user.id, booking_id)


@router.post("/api/mentorship/bookings/{booking_id}/cancel", response_model=MentorshipBookingResponse)
def cancel_booking(
    booking_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return _call(mentorship_service.cancel_booking, db, current_user.id, booking_id)


# ------------------------------------------------------------------ admin

admin = APIRouter(dependencies=[Depends(get_current_admin_user)])


@admin.get("/api/admin/mentorship/purposes", response_model=list[MentorshipPurposeResponse])
def admin_list_purposes(db: Session = Depends(get_db)):
    return mentorship_service.list_all_purposes(db)


@admin.post(
    "/api/admin/mentorship/purposes",
    response_model=MentorshipPurposeResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_purpose(payload: MentorshipPurposeCreate, db: Session = Depends(get_db)):
    return _call(mentorship_service.create_purpose, db, payload)


@admin.put("/api/admin/mentorship/purposes/{purpose_id}", response_model=MentorshipPurposeResponse)
def admin_update_purpose(purpose_id: UUID, payload: MentorshipPurposeUpdate, db: Session = Depends(get_db)):
    return _call(mentorship_service.update_purpose, db, purpose_id, payload)


@admin.get("/api/admin/mentorship/bookings", response_model=MentorshipBookingList)
def admin_list_bookings(
    booking_status: Literal["pending", "confirmed", "rejected", "unavailable", "completed", "cancelled"] | None = Query(
        default=None, alias="status"
    ),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return mentorship_service.list_bookings(db, booking_status, page.limit, page.offset)


@admin.get("/api/admin/mentorship/bookings/{booking_id}", response_model=MentorshipBookingResponse)
def admin_get_booking(booking_id: UUID, db: Session = Depends(get_db)):
    return _call(mentorship_service.get_booking, db, booking_id)


@admin.patch("/api/admin/mentorship/bookings/{booking_id}", response_model=MentorshipBookingResponse)
def admin_update_booking(booking_id: UUID, payload: MentorshipBookingAdminUpdate, db: Session = Depends(get_db)):
    return _call(mentorship_service.update_booking, db, booking_id, payload)


router.include_router(admin)
