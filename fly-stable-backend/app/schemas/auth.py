
import re
from typing import Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    TypeAdapter,
    ValidationInfo,
    field_validator,
    model_validator,
)

from app.schemas.student import StudentProfileResponse


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


def _clean_name(value: str) -> str:
    value = value.strip()
    if len(value) < 2:
        raise ValueError("Name must contain at least 2 characters.")
    if not any(char.isalpha() for char in value):
        raise ValueError("Name must contain letters.")
    return value


def _clean_phone(value: str) -> str:
    value = value.strip()
    # Accept an optional leading + and 10–15 digits.
    if not re.fullmatch(r"\+?[0-9]{10,15}", value):
        raise ValueError("Enter a valid phone number with 10–15 digits.")
    return value


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    password_confirmation: str = Field(min_length=8, max_length=128)
    referral_code: str | None = Field(default=None, min_length=1, max_length=20)

    @model_validator(mode="after")
    def passwords_match(self) -> "SignupRequest":
        if self.password != self.password_confirmation:
            raise ValueError("Passwords do not match.")
        return self

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_name(value)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return _clean_phone(value)


class OAuthSignInRequest(BaseModel):
    id_token: str = Field(min_length=20, max_length=8192)
    nonce: str | None = Field(default=None, max_length=128)
    # Apple shares the user's name only on the first sign-in, and only with the browser.
    name: str | None = Field(default=None, max_length=100)


class OAuthCompleteRequest(BaseModel):
    signup_token: str = Field(min_length=20, max_length=4096)
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=10, max_length=20)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_name(value)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return _clean_phone(value)


class OAuthSignInResponse(BaseModel):
    """signed_in: tokens. phone_required: complete with a phone number. verify_phone: enter the phone OTP."""

    status: Literal["signed_in", "phone_required", "verify_phone"]
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: Literal["bearer"] | None = None
    expires_in: int | None = None
    signup_token: str | None = None
    email: str | None = None
    name: str | None = None
    phone: str | None = None


class SignupResponse(BaseModel):
    id: UUID
    name: str
    email: EmailStr
    phone: str
    role: str
    status: str
    phone_verified: bool
    email_verified: bool
    student_profile_id: UUID
    student_profile: StudentProfileResponse

    model_config = ConfigDict(from_attributes=True)


class IdentifierRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, value: str) -> str:
        value = value.strip()
        if "@" in value:
            return str(TypeAdapter(EmailStr).validate_python(value)).lower()
        if not re.fullmatch(r"\+?[0-9]{10,15}", value):
            raise ValueError("Enter a valid email address or phone number.")
        return value


class RefreshRequest(BaseModel):
    # Browser clients leave this out and send the httpOnly cookie instead.
    refresh_token: str | None = Field(default=None, min_length=32, max_length=512)


class LogoutRequest(RefreshRequest):
    pass


class ForgotPasswordRequest(IdentifierRequest):
    pass


class ResetPasswordRequest(IdentifierRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")
    new_password: str = Field(min_length=8, max_length=128)
    password_confirmation: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.password_confirmation:
            raise ValueError("Passwords do not match.")
        return self


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    password_confirmation: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> "ChangePasswordRequest":
        if self.new_password != self.password_confirmation:
            raise ValueError("Passwords do not match.")
        if self.current_password == self.new_password:
            raise ValueError("The new password must differ from the current password.")
        return self


class OTPRequest(BaseModel):
    channel: Literal["email", "phone"] = Field(
        description=(
            "Choose email for an emailed code or phone for a development "
            "phone code printed in the backend console."
        )
    )
    destination: str = Field(
        min_length=3,
        max_length=255,
        description="Email address when channel=email; phone number when channel=phone.",
    )
    purpose: Literal["registration", "login", "reset"] = Field(
        description=(
            "Use registration to verify the account before student login; "
            "both email and phone must be verified."
        )
    )

    @field_validator("destination")
    @classmethod
    def validate_destination(cls, value: str, info: ValidationInfo) -> str:
        value = value.strip()
        if info.data.get("channel") == "email":
            return str(TypeAdapter(EmailStr).validate_python(value)).lower()
        if not re.fullmatch(r"\+?[0-9]{10,15}", value):
            raise ValueError("Enter a valid phone number with 10–15 digits.")
        return value


class OTPVerifyRequest(OTPRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")


class PhoneOTPRequest(OTPRequest):
    channel: Literal["phone"] = "phone"


class EmailOTPRequest(OTPRequest):
    channel: Literal["email"] = "email"


class PhoneOTPVerifyRequest(PhoneOTPRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")


class EmailOTPVerifyRequest(EmailOTPRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")


class OTPVerifyResponse(BaseModel):
    verified: bool = True
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: Literal["bearer"] | None = None
    expires_in: int | None = None


class AuthUserResponse(BaseModel):
    id: UUID
    name: str
    email: EmailStr
    phone: str | None
    role: str
    status: str
    email_verified: bool
    phone_verified: bool

    model_config = ConfigDict(from_attributes=True)
