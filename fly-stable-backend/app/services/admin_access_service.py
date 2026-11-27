import logging
import secrets
from datetime import datetime
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.email import EmailConfigurationError, EmailDeliveryError
from app.core.timezone import IST
from app.models.admin_access import Admin, AdminAccessRequest, SuperAdmin
from app.models.admin_user import AdminUser
from app.schemas.admin_access import AdminSignupRequest
from app.services import notification_service, otp_service
from app.services.auth_service import (
    admin_account_for_user, password_hash, password_matches, revoke_all_refresh_tokens,
)

logger = logging.getLogger(__name__)
SETUP_PURPOSE = "admin_setup"
SIGNUP_PURPOSE = "admin_signup"


def submit_request(db: Session, payload: AdminSignupRequest) -> AdminAccessRequest:
    request_id = db.scalar(
        insert(AdminAccessRequest).values(name=payload.name, email=payload.email)
        .on_conflict_do_nothing(index_elements=["email"], index_where=text("status = 'Pending'"))
        .returning(AdminAccessRequest.id)
    )
    # Check after inserting, so a concurrent approval has committed its account before this check.
    # Only administrator accounts count: a student account with the same email is a separate account.
    if request_id is None or db.scalar(select(AdminUser.id).where(AdminUser.email == payload.email)):
        db.rollback()
        raise HTTPException(status_code=409, detail="An admin request or account already exists for this email.")

    access_request = db.get(AdminAccessRequest, request_id)
    if payload.password is not None:
        applicant_id = db.scalar(
            insert(AdminUser).values(
                id=uuid4(), name=payload.name, email=payload.email,
                password_hash=password_hash.hash(payload.password),
            ).on_conflict_do_nothing(index_elements=["email"]).returning(AdminUser.id)
        )
        if applicant_id is None:
            db.rollback()
            raise HTTPException(status_code=409, detail="An admin request or account already exists for this email.")
        access_request.applicant_user_id = applicant_id
        access_request.phone = payload.phone

    notification_service.publish_admin_event(
        db, notification_service.AdminEvent.ADMIN_ACCESS_REQUEST_CREATED, "New admin access request",
        "An administrator has requested access.", "admin_access_request", request_id, request_id=request_id,
    )
    db.commit()
    return access_request


def send_signup_code(db: Session, email: str) -> None:
    user_id = db.scalar(
        select(AdminAccessRequest.applicant_user_id).where(
            AdminAccessRequest.email == email,
            AdminAccessRequest.status == "Pending",
            AdminAccessRequest.email_verified_at.is_(None),
        )
    )
    if user_id is not None:
        _send_email_code(db, user_id, email, SIGNUP_PURPOSE)


def verify_signup_email(db: Session, email: str, password: str, code: str) -> None:
    invalid = HTTPException(status_code=400, detail="The password or email code is invalid or expired.")
    access_request = db.scalar(
        select(AdminAccessRequest).where(
            AdminAccessRequest.email == email,
            AdminAccessRequest.status == "Pending",
            AdminAccessRequest.applicant_user_id.is_not(None),
        ).with_for_update()
    )
    if access_request is None:
        raise invalid
    user = db.scalar(select(AdminUser).where(AdminUser.id == access_request.applicant_user_id).with_for_update())
    if user is None or user.status != "active" or not password_matches(password, user.password_hash):
        raise invalid
    if access_request.email_verified_at is not None:
        return
    try:
        otp_service.verify_otp(db, user.id, "email", email, code, SIGNUP_PURPOSE, commit=False, admin=True)
    except (
        otp_service.OTPAttemptsExceededError, otp_service.OTPExpiredError,
        otp_service.OTPInvalidError, otp_service.OTPNotFoundError,
    ) as error:
        raise invalid from error
    user.email_verified = True
    access_request.email_verified_at = datetime.now(IST)
    db.commit()


def _provision_sub_admin(db: Session, access_request: AdminAccessRequest) -> Admin:
    email = access_request.email
    if access_request.applicant_user_id is None:
        user = _prepare_legacy_identity(db, access_request)
    else:
        user = db.scalar(select(AdminUser).where(AdminUser.id == access_request.applicant_user_id).with_for_update())
        if not access_request.email_verified_at or not user.email_verified:
            raise HTTPException(status_code=409, detail="The applicant must verify their email before approval.")
        if user.status != "active" or user.email != email or user.admin_role is not None:
            raise HTTPException(status_code=409, detail="The authentication identity is unavailable for approval.")

    user.admin_role = "sub_admin"
    db.flush()
    account = Admin(user_id=user.id, is_active=user.email_verified)
    db.add(account)
    db.flush()
    return account


def _prepare_legacy_identity(db: Session, access_request: AdminAccessRequest) -> AdminUser:
    """Administrator account for a request made without a password; the password is set by email code."""
    email = access_request.email
    identities = select(AdminUser).where(AdminUser.email == email).with_for_update()
    user = db.scalar(identities)
    if user is None:
        db.execute(
            insert(AdminUser).values(
                id=uuid4(),
                name=access_request.name,
                email=email,
                password_hash=password_hash.hash(secrets.token_urlsafe(48)),
            ).on_conflict_do_nothing(index_elements=["email"])
        )
        user = db.scalar(identities)
    if user is None or user.status != "active" or user.admin_role is not None:
        raise HTTPException(status_code=409, detail="The authentication identity is unavailable for approval.")
    user.email_verified = False
    revoke_all_refresh_tokens(db, user, scope="admin", commit=False)
    return user


def review_request(
    db: Session, request_id: UUID, reviewer_id: UUID, decision: str
) -> tuple[AdminAccessRequest, bool]:
    access_request = db.scalar(
        select(AdminAccessRequest).where(AdminAccessRequest.id == request_id).with_for_update()
    )
    if access_request is None:
        raise HTTPException(status_code=404, detail="Admin access request not found.")
    if access_request.status == decision:
        db.commit()
        return access_request, False
    if access_request.status != "Pending":
        raise HTTPException(status_code=409, detail="This request already has a different decision.")

    if decision == "Approved":
        access_request.admin_account_id = _provision_sub_admin(db, access_request).id
    access_request.status = decision
    access_request.reviewer_id = reviewer_id
    access_request.reviewed_at = datetime.now(IST)
    db.commit()
    return access_request, True


def setup_identity(
    db: Session, email: str, *, lock: bool = False
) -> tuple[AdminUser, Admin | SuperAdmin] | None:
    statement = select(AdminUser).where(AdminUser.email == email, AdminUser.status == "active")
    user = db.scalar(statement.with_for_update() if lock else statement)
    if user is None:
        return None
    account = admin_account_for_user(db, user, lock=lock)
    if account is None:
        return None
    if isinstance(account, SuperAdmin):
        return (user, account) if account.is_active else None
    approved = db.scalar(
        select(AdminAccessRequest.id).where(
            AdminAccessRequest.admin_account_id == account.id, AdminAccessRequest.status == "Approved"
        )
    )
    # A deactivated account with completed setup stays deactivated.
    if approved and (account.is_active or not user.email_verified):
        return user, account
    return None


def send_setup_code(db: Session, email: str) -> None:
    identity = setup_identity(db, email)
    if identity is None:
        return
    user, _ = identity
    _send_email_code(db, user.id, email, SETUP_PURPOSE)


def _send_email_code(db: Session, user_id: UUID, email: str, purpose: str) -> None:
    try:
        otp_service.create_otp(db, user_id, "email", email, purpose, admin=True)
    except otp_service.OTPResendLimitError:
        pass
    except (EmailConfigurationError, EmailDeliveryError):
        logger.warning("Admin verification email delivery failed (purpose=%s).", purpose)
