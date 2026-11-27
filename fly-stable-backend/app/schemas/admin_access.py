from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.auth import _clean_name, _clean_phone
from app.schemas.notification import NotificationResponse


class AdminEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class AdminSignupRequest(AdminEmailRequest):
    name: str = Field(min_length=2, max_length=100)
    phone: str | None = Field(default=None, min_length=10, max_length=20)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    password_confirmation: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_name(value)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        return _clean_phone(value) if value is not None else None

    @model_validator(mode="after")
    def validate_credentials(self) -> "AdminSignupRequest":
        if self.phone is None and self.password is None and self.password_confirmation is None:
            return self
        if self.phone is None or self.password is None or self.password_confirmation is None:
            raise ValueError("Mobile number, password and password confirmation are required together.")
        if self.password != self.password_confirmation:
            raise ValueError("Passwords do not match.")
        return self


class AdminSignupVerifyRequest(AdminEmailRequest):
    password: str = Field(min_length=8, max_length=128)
    code: str = Field(pattern=r"^[0-9]{6}$")


class AdminSetupVerifyRequest(AdminEmailRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")
    new_password: str = Field(min_length=8, max_length=128)
    password_confirmation: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> "AdminSetupVerifyRequest":
        if self.new_password != self.password_confirmation:
            raise ValueError("Passwords do not match.")
        return self


class AdminAccessRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    status: Literal["Pending", "Approved", "Rejected"]
    submitted_at: datetime
    reviewer_id: UUID | None
    reviewed_at: datetime | None
    admin_account_id: UUID | None
    phone: str | None
    email_verified_at: datetime | None


class AdminSignupResponse(AdminAccessRequestResponse):
    email_verification_required: bool


class AdminReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["Approved", "Rejected"]


class AdminNotificationResponse(NotificationResponse):
    request_id: UUID | None


class AdminNotificationItemResponse(AdminNotificationResponse):
    request: AdminAccessRequestResponse | None


class AdminMeResponse(BaseModel):
    id: UUID
    user_id: UUID
    name: str
    email: str
    role: Literal["super_admin", "sub_admin"]
