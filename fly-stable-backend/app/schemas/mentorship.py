"""Mentorship: purposes (what a session is for, with its price) and purpose-based bookings."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

# Duration is fixed throughout the mentorship booking flow.
SessionDuration = Literal[60]
BookingStatus = Literal["pending", "confirmed", "rejected", "unavailable", "completed", "cancelled"]


def _required_text(value: str, field: str) -> str:
    if not value.strip():
        raise ValueError(f"{field} cannot be blank.")
    return value.strip()


# ------------------------------------------------------------------ purposes


class MentorshipPurposeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str = Field(min_length=1, max_length=2000)
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        return _required_text(value, "Purpose name")

    @field_validator("description")
    @classmethod
    def description_not_blank(cls, value: str) -> str:
        return _required_text(value, "Description")


class MentorshipPurposeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, min_length=1, max_length=2000)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str | None) -> str | None:
        return None if value is None else _required_text(value, "Purpose name")

    @field_validator("description")
    @classmethod
    def description_not_blank(cls, value: str | None) -> str | None:
        return None if value is None else _required_text(value, "Description")


class MentorshipPurposeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str
    price: Decimal
    is_active: bool
    created_at: datetime
    updated_at: datetime


class BookingWindowResponse(BaseModel):
    """When sessions can be booked: from today to one calendar month ahead, 10 AM to 10 PM IST."""

    first_date: date
    last_date: date
    day_start: time
    day_end: time
    slot_step_minutes: int
    durations: list[int]
    timezone: str


class AvailabilitySlot(BaseModel):
    start_time: time
    end_time: time
    available: bool


# ------------------------------------------------------------------ bookings


class MentorshipBookingCreate(BaseModel):
    """The student and the price come from the server, never from the request."""

    model_config = ConfigDict(extra="forbid")

    purpose_id: UUID
    session_date: date
    start_time: time
    duration_minutes: SessionDuration = 60


class BookingMentor(BaseModel):
    name: str


class MentorshipBookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    student_id: UUID
    student_name: str
    student_email: str
    student_mobile: str | None
    purpose_id: UUID
    purpose_name: str
    purpose_description: str
    mentor: BookingMentor | None = None
    amount: Decimal
    session_date: date
    start_time: time
    end_time: time
    duration_minutes: int
    booking_status: str
    payment_status: str
    meeting_link: str | None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None


class MentorshipBookingList(BaseModel):
    items: list[MentorshipBookingResponse]
    total: int


class MentorshipBookingAdminUpdate(BaseModel):
    """Update a session's status, time, meeting link or assigned mentor."""

    model_config = ConfigDict(extra="forbid")

    booking_status: BookingStatus | None = None
    session_date: date | None = None
    start_time: time | None = None
    duration_minutes: SessionDuration | None = None
    meeting_link: str | None = Field(default=None, max_length=2000)
    mentor_name: str | None = Field(default=None, max_length=150)

    @field_validator("mentor_name")
    @classmethod
    def mentor_name_not_blank(cls, value: str | None) -> str | None:
        return None if value is None else _required_text(value, "Mentor name")
