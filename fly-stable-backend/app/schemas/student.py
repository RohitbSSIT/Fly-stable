
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class StudentProfileCreate(BaseModel):
    profile_photo: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    aviation_goal: str | None = None


class StudentProfileUpdate(BaseModel):
    profile_photo: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    aviation_goal: str | None = None


class StudentProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    profile_photo: str | None
    date_of_birth: date | None
    gender: str | None
    city: str | None
    state: str | None
    country: str | None
    aviation_goal: str | None
    student_id: str | None
    created_at: datetime
    updated_at: datetime
    application_status: Literal["approved", "rejected"] | None
    application_reviewed_at: datetime | None


class StudentApplicationReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "rejected"]

