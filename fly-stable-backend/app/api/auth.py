import logging
import secrets
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.api.deps import get_current_student_user, get_db
from app.core.config import settings
from app.core.email import EmailConfigurationError, EmailDeliveryError
from app.core.jwt import create_access_token
from app.core.session_cookie import (
    clear_refresh_cookie,
    deliver_tokens,
    refresh_token_from,
)
from app.core.sms import SmsConfigurationError, SmsDeliveryError
from app.models.refresh_token import RefreshToken
from app.models.student_profile import StudentProfile
from app.models.admin_user import AdminUser
from app.models.user import User
from app.schemas.auth import (
    AuthUserResponse,
    ChangePasswordRequest,
    EmailOTPRequest,
    EmailOTPVerifyRequest,
    ForgotPasswordRequest,
    LogoutRequest,
    OAuthCompleteRequest,
    OAuthSignInRequest,
    OAuthSignInResponse,
    OTPRequest,
    OTPVerifyRequest,
    OTPVerifyResponse,
    PhoneOTPRequest,
    PhoneOTPVerifyRequest,
    RefreshRequest,
    ResetPasswordRequest,
    SignupRequest,
    SignupResponse,
    TokenResponse,
)
from app.schemas.student import StudentProfileResponse
from app.services.auth_service import (
    InvalidRefreshTokenError,
    SessionScope,
    active_admin_account,
    issue_refresh_token,
    password_hash,
    password_matches as _password_matches,
    revoke_all_refresh_tokens,
    revoke_refresh_token,
    rotate_refresh_token,
)
from app.models.oauth_identity import OAuthIdentity
from app.services import referral_service
from app.services import notification_events, oauth_service
from app.services.oauth_service import OAuthError, ProviderName
from app.services.otp_service import (
    OTPAttemptsExceededError,
    OTPExpiredError,
    OTPInvalidError,
    OTPNotFoundError,
    OTPResendLimitError,
    create_otp,
    verify_otp,
)
from app.services import rate_limit
from app.services.rate_limit import (
    ADMIN_LOGIN_FAILURES,
    ADMIN_LOGIN_FAILURES_PER_IP,
    LOGIN_FAILURES,
    LOGIN_FAILURES_PER_IP,
    OAUTH_SIGN_IN,
    OTP_REQUEST,
    OTP_VERIFY,
    SIGNUP,
    TOKEN_REFRESH,
    client_ip,
    per_ip,
)


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["Authentication"])
otp_router = APIRouter(prefix="/api/otp", tags=["OTP Verification"])
_DUMMY_PASSWORD_HASH = password_hash.hash("not-a-real-user-password")

_DELIVERY_ERRORS = (
    EmailConfigurationError,
    EmailDeliveryError,
    SmsConfigurationError,
    SmsDeliveryError,
)
_GENERIC_OTP_MESSAGE = (
    "If the account and destination are eligible, a verification code has been sent."
)


def _find_user(db: Session, channel: str, destination: str, *, lock: bool = False) -> User | None:
    field = User.email if channel == "email" else User.phone
    statement = select(User).where(field == destination, User.role == "student")
    return db.scalar(statement.with_for_update() if lock else statement)


def _token_response(user: User, refresh_token: str, *, scope: SessionScope = "student") -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(str(user.id), extra_claims={"session_scope": scope}),
        refresh_token=refresh_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def _create_token_response(
    db: Session,
    user: User,
    request: Request | None,
    *,
    scope: SessionScope = "student",
) -> TokenResponse:
    user.last_login_at = datetime.now(IST)
    refresh_token = issue_refresh_token(db, user, request, scope=scope)
    db.commit()
    return _token_response(user, refresh_token, scope=scope)


def _request_otp(
    db: Session,
    payload: OTPRequest,
) -> None:
    user = _find_user(db, payload.channel, payload.destination)
    if user is None or user.status != "active":
        return
    if payload.purpose == "registration" and getattr(
        user, f"{payload.channel}_verified"
    ):
        return

    try:
        create_otp(db, user.id, payload.channel, payload.destination, payload.purpose)
    except OTPResendLimitError:
        return
    except _DELIVERY_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The verification code could not be delivered.",
        ) from error


@router.post(
    "/signup",
    dependencies=[Depends(per_ip(SIGNUP))],
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
)
def signup(
    payload: SignupRequest,
    db: Session = Depends(get_db),
) -> SignupResponse:
    existing = db.scalar(
        select(User).where(
            or_(
                User.email == str(payload.email),
                User.phone == payload.phone,
            )
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email or phone already exists.",
        )

    user = User(
        name=payload.name,
        email=str(payload.email),
        phone=payload.phone,
        password_hash=password_hash.hash(payload.password),
        role="student",
        phone_verified=False,
        email_verified=False,
        status="active",
    )
    try:
        db.add(user)
        db.flush()
        now = datetime.now(IST)
        student_profile = StudentProfile(
            user_id=user.id,
            created_at=now,
            updated_at=now,
        )
        db.add(student_profile)
        if payload.referral_code:
            referral_service.attribute_registration(db, user, payload.referral_code)
        db.commit()
        db.refresh(user)
        db.refresh(student_profile)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email or phone already exists.",
        ) from error
    except Exception:
        db.rollback()
        raise

    for channel in ("email", "phone"):
        _send_registration_otp(db, channel, user)

    return SignupResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        status=user.status,
        phone_verified=user.phone_verified,
        email_verified=user.email_verified,
        student_profile_id=student_profile.id,
        student_profile=StudentProfileResponse.model_validate(student_profile),
    )


@router.post("/login", response_model=TokenResponse)
def login_endpoint(
    request: Request,
    response: Response,
    credentials: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> TokenResponse:
    return deliver_tokens(request, response, login(credentials, db, request))


def login(
    credentials: OAuth2PasswordRequestForm,
    db: Session,
    request: Request | None = None,
    *,
    scope: SessionScope = "student",
) -> TokenResponse:
    identifier = credentials.username.strip()
    ip = client_ip(request)
    # Keyed by identifier + IP (and IP alone), so a 429 says nothing about whether the account exists.
    attempt_key = f"{identifier}|{ip}"
    locked_message = "Too many failed sign-in attempts. Try again in a few minutes."
    account_limit, ip_limit = (
        (ADMIN_LOGIN_FAILURES, ADMIN_LOGIN_FAILURES_PER_IP)
        if scope == "admin"
        else (LOGIN_FAILURES, LOGIN_FAILURES_PER_IP)
    )
    rate_limit.ensure_not_exhausted(db, account_limit, attempt_key, locked_message)
    rate_limit.ensure_not_exhausted(db, ip_limit, ip, locked_message)
    # Administrators sign in from their own table; a student account never unlocks the Command Center.
    account_model = AdminUser if scope == "admin" else User
    user = db.scalar(
        select(account_model).where(
            or_(account_model.email == identifier.lower(), account_model.phone == identifier)
        ).with_for_update()
    )
    password_valid = _password_matches(
        credentials.password,
        user.password_hash if user is not None else _DUMMY_PASSWORD_HASH,
    )
    eligible = user is not None and (
        active_admin_account(db, user) is not None
        if scope == "admin"
        else user.role == "student" and user.email_verified and user.phone_verified
    )
    if (
        user is None
        or user.status != "active"
        or not eligible
        or not password_valid
    ):
        rate_limit.hit(db, account_limit, attempt_key)
        rate_limit.hit(db, ip_limit, ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    rate_limit.clear(db, account_limit, attempt_key)
    return _create_token_response(db, user, request, scope=scope)


def _send_registration_otp(db: Session, channel: Literal["email", "phone"], user: User) -> None:
    # The account exists now, so a delivery problem must not fail the request:
    # the student can request a new code from /api/otp/{channel}/request.
    try:
        _request_otp(
            db,
            OTPRequest(channel=channel, destination=getattr(user, channel), purpose="registration"),
        )
    except HTTPException:
        logger.warning("Registration %s OTP could not be delivered.", channel)


def _verify_phone_response(user: User) -> OAuthSignInResponse:
    return OAuthSignInResponse(status="verify_phone", email=user.email, name=user.name, phone=user.phone)


@router.post(
    "/oauth/complete",
    response_model=OAuthSignInResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(per_ip(OAUTH_SIGN_IN))],
)
def complete_oauth_signup(
    payload: OAuthCompleteRequest,
    db: Session = Depends(get_db),
) -> OAuthSignInResponse:
    """Create the student account for a new Google/Apple identity; the phone OTP finishes it."""
    try:
        identity = oauth_service.read_signup_token(payload.signup_token)
    except OAuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from error
    conflict = HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="An account with this email or phone already exists.",
    )
    if db.scalar(select(User.id).where(or_(User.email == identity.email, User.phone == payload.phone))):
        raise conflict

    user = User(
        name=payload.name,
        email=identity.email,
        phone=payload.phone,
        # No password yet ("forgot password" sets one); this random value can never be typed.
        password_hash=password_hash.hash(secrets.token_urlsafe(32)),
        role="student",
        email_verified=True,
        phone_verified=False,
        status="active",
    )
    try:
        db.add(user)
        db.flush()
        now = datetime.now(IST)
        db.add(StudentProfile(user_id=user.id, created_at=now, updated_at=now))
        db.add(
            OAuthIdentity(
                user_id=user.id, provider=identity.provider, subject=identity.subject, email=identity.email
            )
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise conflict from error

    _send_registration_otp(db, "phone", user)
    return _verify_phone_response(user)


@router.post(
    "/oauth/{provider}",
    response_model=OAuthSignInResponse,
    dependencies=[Depends(per_ip(OAUTH_SIGN_IN))],
)
def oauth_sign_in(
    provider: ProviderName,
    payload: OAuthSignInRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> OAuthSignInResponse:
    try:
        identity = oauth_service.verify_id_token(provider, payload.id_token, payload.nonce)
        user = oauth_service.find_or_link_user(db, identity)
    except OAuthError as error:
        db.rollback()
        raise HTTPException(status_code=error.status_code, detail=error.detail) from error

    if user is None:
        name = identity.name or payload.name
        return OAuthSignInResponse(
            status="phone_required",
            signup_token=oauth_service.create_signup_token(identity),
            email=identity.email,
            name=name.strip() if name else None,
        )
    if user.status != "active":
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account cannot sign in. Please contact support.")
    if not user.phone_verified:
        db.commit()
        _send_registration_otp(db, "phone", user)
        return _verify_phone_response(user)

    tokens = _create_token_response(db, user, request)
    return deliver_tokens(request, response, OAuthSignInResponse(status="signed_in", **tokens.model_dump()))


@router.post("/refresh", response_model=TokenResponse, dependencies=[Depends(per_ip(TOKEN_REFRESH))])
def refresh_access_token(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = None,
    db: Session = Depends(get_db),
) -> TokenResponse:
    return refresh_session(request, response, payload, db)


def refresh_session(
    request: Request, response: Response, payload: RefreshRequest | None, db: Session,
    *, scope: SessionScope = "student",
) -> TokenResponse:
    admin = scope == "admin"
    token = refresh_token_from(request, payload.refresh_token if payload else None, admin=admin)
    try:
        user, rotated_token = rotate_refresh_token(db, token, request, scope=scope)
    except InvalidRefreshTokenError as error:
        failure = HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The refresh token is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        )
        if payload is None or payload.refresh_token is None:
            # Drop the dead cookie so the browser stops presenting it.
            cleared = Response()
            clear_refresh_cookie(cleared, admin=admin)
            failure.headers["set-cookie"] = cleared.headers["set-cookie"]
        raise failure from error

    return deliver_tokens(request, response, _token_response(user, rotated_token, scope=scope), admin=admin)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    payload: LogoutRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
) -> dict[str, str]:
    token = refresh_token_from(request, payload.refresh_token if payload else None)
    revoke_refresh_token(db, current_user, token)
    clear_refresh_cookie(response)
    return {"message": "The current session has been signed out."}


@router.post("/logout-all")
def logout_all(
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
) -> dict[str, str]:
    revoke_all_refresh_tokens(db, current_user)
    clear_refresh_cookie(response)
    return {"message": "All refresh-token sessions have been revoked."}


@router.get("/me", response_model=AuthUserResponse)
def get_me(current_user: User = Depends(get_current_student_user)) -> User:
    # Student accounts only; administrators read their account from /api/admin/me.
    return current_user


@router.post(
    "/forgot-password",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(per_ip(OTP_REQUEST))],
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    channel: Literal["email", "phone"] = (
        "email" if "@" in payload.identifier else "phone"
    )
    _request_otp(
        db,
        OTPRequest(
            channel=channel,
            destination=payload.identifier,
            purpose="reset",
        ),
    )
    return {"message": _GENERIC_OTP_MESSAGE}


@router.post("/reset-password", dependencies=[Depends(per_ip(OTP_VERIFY))])
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    channel: Literal["email", "phone"] = (
        "email" if "@" in payload.identifier else "phone"
    )
    user = _find_user(db, channel, payload.identifier, lock=True)
    if user is None or user.status != "active":
        raise HTTPException(status_code=400, detail="The code is invalid or expired.")

    try:
        verify_otp(
            db,
            user.id,
            channel,
            payload.identifier,
            payload.code,
            "reset",
            commit=False,
        )
    except (
        OTPAttemptsExceededError,
        OTPExpiredError,
        OTPInvalidError,
        OTPNotFoundError,
    ) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    user.password_hash = password_hash.hash(payload.new_password)
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user.id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(IST))
    )
    db.commit()
    return {"message": "Your password has been reset."}


@router.post("/change-password")
def change_password(
    response: Response,
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
) -> dict[str, str]:
    current_user = db.scalar(
        select(User).where(User.id == current_user.id, User.role == "student", User.status == "active")
        .with_for_update().execution_options(populate_existing=True)
    )
    if current_user is None:
        raise HTTPException(status_code=403, detail="Student access is required.")
    if not _password_matches(
        payload.current_password,
        current_user.password_hash,
    ):
        raise HTTPException(status_code=400, detail="The current password is incorrect.")

    current_user.password_hash = password_hash.hash(payload.new_password)
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.user_id == current_user.id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(IST))
    )
    db.commit()
    clear_refresh_cookie(response)
    return {"message": "Your password has been changed. Sign in again on your devices."}


def request_otp(
    payload: OTPRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    _request_otp(db, payload)
    return {"message": _GENERIC_OTP_MESSAGE}


def verify_requested_otp(
    request: Request,
    payload: OTPVerifyRequest,
    db: Session = Depends(get_db),
) -> OTPVerifyResponse:
    if payload.purpose == "reset":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use /api/auth/reset-password to verify a reset code.",
        )

    user = _find_user(db, payload.channel, payload.destination, lock=True)
    if user is None or user.status != "active":
        raise HTTPException(status_code=400, detail="The code is invalid or expired.")
    try:
        verify_otp(
            db,
            user.id,
            payload.channel,
            payload.destination,
            payload.code,
            payload.purpose,
            commit=False,
        )
    except (
        OTPAttemptsExceededError,
        OTPExpiredError,
        OTPInvalidError,
        OTPNotFoundError,
    ) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    was_complete = user.email_verified and user.phone_verified
    setattr(user, f"{payload.channel}_verified", True)
    if not was_complete and user.email_verified and user.phone_verified:
        # Both channels verified for the first time: the application reaches the admins (MED-03).
        notification_events.application_verified(db, user)
    if (
        payload.purpose == "login"
        and user.email_verified
        and user.phone_verified
    ):
        tokens = _create_token_response(db, user, request)
        return OTPVerifyResponse(
            access_token=tokens.access_token,
            refresh_token=tokens.refresh_token,
            token_type=tokens.token_type,
            expires_in=tokens.expires_in,
        )

    db.commit()
    return OTPVerifyResponse()


@otp_router.post(
    "/phone/request",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(per_ip(OTP_REQUEST))],
    description=(
        "Request a phone OTP. During development with "
        "OTP_DELIVERY_MODE=console, OTPs are printed in the backend console."
    ),
)
def request_phone_otp(
    payload: PhoneOTPRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return request_otp(
        OTPRequest(
            channel="phone",
            destination=payload.destination,
            purpose=payload.purpose,
        ),
        db,
    )


@otp_router.post("/phone/verify", response_model=OTPVerifyResponse, dependencies=[Depends(per_ip(OTP_VERIFY))])
def verify_phone_otp(
    request: Request,
    response: Response,
    payload: PhoneOTPVerifyRequest,
    db: Session = Depends(get_db),
) -> OTPVerifyResponse:
    verified = verify_requested_otp(
        request,
        OTPVerifyRequest(
            channel="phone",
            destination=payload.destination,
            purpose=payload.purpose,
            code=payload.code,
        ),
        db,
    )
    return deliver_tokens(request, response, verified)


@otp_router.post(
    "/email/request",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(per_ip(OTP_REQUEST))],
    description="Request an email OTP delivered to the destination using SMTP.",
)
def request_email_otp(
    payload: EmailOTPRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return request_otp(
        OTPRequest(
            channel="email",
            destination=payload.destination,
            purpose=payload.purpose,
        ),
        db,
    )


@otp_router.post("/email/verify", response_model=OTPVerifyResponse, dependencies=[Depends(per_ip(OTP_VERIFY))])
def verify_email_otp(
    request: Request,
    response: Response,
    payload: EmailOTPVerifyRequest,
    db: Session = Depends(get_db),
) -> OTPVerifyResponse:
    verified = verify_requested_otp(
        request,
        OTPVerifyRequest(
            channel="email",
            destination=payload.destination,
            purpose=payload.purpose,
            code=payload.code,
        ),
        db,
    )
    return deliver_tokens(request, response, verified)
