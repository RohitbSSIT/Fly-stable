from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api import auth
from app.api.deps import (
    Pagination,
    get_current_admin_account,
    get_current_admin_user,
    get_current_super_admin,
    get_db,
    pagination,
)
from app.core.session_cookie import clear_refresh_cookie, deliver_tokens, refresh_token_from
from app.models.admin_access import Admin, AdminAccessRequest, AdminNotification, SuperAdmin
from app.models.admin_user import AdminUser
from app.schemas.admin_access import (
    AdminAccessRequestResponse,
    AdminEmailRequest,
    AdminMeResponse,
    AdminNotificationItemResponse,
    AdminNotificationResponse,
    AdminReviewRequest,
    AdminSetupVerifyRequest,
    AdminSignupRequest,
    AdminSignupResponse,
    AdminSignupVerifyRequest,
)
from app.schemas.auth import LogoutRequest, RefreshRequest, TokenResponse
from app.schemas.notification import MarkAllReadResponse, UnreadCountResponse
from app.services import admin_access_service, notification_service, otp_service
from app.services.auth_service import password_hash, revoke_all_refresh_tokens, revoke_refresh_token
from app.services.rate_limit import OTP_REQUEST, OTP_VERIFY, SIGNUP, TOKEN_REFRESH, per_ip

router = APIRouter(prefix="/api/admin", tags=["Admin - Authentication and Access"])


@router.post("/login", response_model=TokenResponse)
def login(
    request: Request,
    response: Response,
    credentials: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> TokenResponse:
    return deliver_tokens(request, response, auth.login(credentials, db, request, scope="admin"), admin=True)


@router.post("/refresh", response_model=TokenResponse, dependencies=[Depends(per_ip(TOKEN_REFRESH))])
def refresh(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = None,
    db: Session = Depends(get_db),
) -> TokenResponse:
    return auth.refresh_session(request, response, payload, db, scope="admin")


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    payload: LogoutRequest | None = None,
    user: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    token = refresh_token_from(request, payload.refresh_token if payload else None, admin=True)
    revoke_refresh_token(db, user, token, scope="admin")
    clear_refresh_cookie(response, admin=True)
    return {"message": "The current session has been signed out."}


@router.post("/logout-all")
def logout_all(
    response: Response,
    user: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    revoke_all_refresh_tokens(db, user, scope="admin")
    clear_refresh_cookie(response, admin=True)
    return {"message": "All refresh-token sessions have been revoked."}


@router.get("/me", response_model=AdminMeResponse)
def me(
    user: AdminUser = Depends(get_current_admin_user),
    account: Admin | SuperAdmin = Depends(get_current_admin_account),
) -> AdminMeResponse:
    return AdminMeResponse(
        id=account.id, user_id=user.id, name=user.name, email=user.email.strip().lower(), role=account.role
    )


@router.post(
    "/signup", response_model=AdminSignupResponse, status_code=201,
    dependencies=[Depends(per_ip(SIGNUP))],
)
def signup(payload: AdminSignupRequest, db: Session = Depends(get_db)) -> AdminSignupResponse:
    access_request = admin_access_service.submit_request(db, payload)
    verify_email = access_request.applicant_user_id is not None
    if verify_email:
        admin_access_service.send_signup_code(db, access_request.email)
    return AdminSignupResponse(
        **AdminAccessRequestResponse.model_validate(access_request).model_dump(),
        email_verification_required=verify_email,
    )


@router.post("/signup/resend", status_code=202, dependencies=[Depends(per_ip(OTP_REQUEST))])
def resend_signup_email(payload: AdminEmailRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    admin_access_service.send_signup_code(db, payload.email)
    return {"message": "If the request is eligible, a verification code has been sent."}


@router.post("/signup/verify", dependencies=[Depends(per_ip(OTP_VERIFY))])
def verify_signup(payload: AdminSignupVerifyRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    admin_access_service.verify_signup_email(db, payload.email, payload.password, payload.code)
    return {"message": "Email verified. You can sign in after a Super Admin approves your request."}


@router.post("/setup/request", status_code=202, dependencies=[Depends(per_ip(OTP_REQUEST))])
def request_setup_code(payload: AdminEmailRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    admin_access_service.send_setup_code(db, payload.email)
    return {"message": "If the account is eligible, a verification code has been sent."}


@router.post("/setup/verify", dependencies=[Depends(per_ip(OTP_VERIFY))])
def verify_setup(payload: AdminSetupVerifyRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    invalid_code = HTTPException(status_code=400, detail="The code is invalid or expired.")
    identity = admin_access_service.setup_identity(db, payload.email, lock=True)
    if identity is None:
        raise invalid_code

    user, account = identity
    try:
        otp_service.verify_otp(
            db, user.id, "email", payload.email, payload.code, admin_access_service.SETUP_PURPOSE,
            commit=False, admin=True,
        )
    except (
        otp_service.OTPAttemptsExceededError,
        otp_service.OTPExpiredError,
        otp_service.OTPInvalidError,
        otp_service.OTPNotFoundError,
    ) as error:
        raise invalid_code from error

    user.password_hash = password_hash.hash(payload.new_password)
    user.email_verified = True
    account.is_active = True
    revoke_all_refresh_tokens(db, user, scope="admin", commit=False)
    db.commit()
    return {"message": "Your password has been set. Sign in to the Command Center."}


@router.get("/access-requests", response_model=list[AdminAccessRequestResponse])
def pending_requests(
    _: SuperAdmin = Depends(get_current_super_admin),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(AdminAccessRequest).where(AdminAccessRequest.status == "Pending")
        .order_by(AdminAccessRequest.submitted_at.desc(), AdminAccessRequest.id)
        .offset(page.offset).limit(page.limit)
    ).all()


@router.get("/access-requests/history", response_model=list[AdminAccessRequestResponse])
def review_history(
    _: SuperAdmin = Depends(get_current_super_admin),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(AdminAccessRequest).where(AdminAccessRequest.status != "Pending")
        .order_by(AdminAccessRequest.reviewed_at.desc(), AdminAccessRequest.id)
        .offset(page.offset).limit(page.limit)
    ).all()


@router.get("/access-requests/{request_id}", response_model=AdminAccessRequestResponse)
def request_details(
    request_id: UUID,
    _: SuperAdmin = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
) -> AdminAccessRequest:
    access_request = db.get(AdminAccessRequest, request_id)
    if access_request is None:
        raise HTTPException(status_code=404, detail="Admin access request not found.")
    return access_request


@router.post("/access-requests/{request_id}/review", response_model=AdminAccessRequestResponse)
def review(
    request_id: UUID,
    payload: AdminReviewRequest,
    reviewer: SuperAdmin = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
) -> AdminAccessRequest:
    access_request, changed = admin_access_service.review_request(db, request_id, reviewer.id, payload.decision)
    if changed and payload.decision == "Approved" and access_request.applicant_user_id is None:
        admin_access_service.send_setup_code(db, access_request.email)
    return access_request


@router.get("/notifications", response_model=list[AdminNotificationItemResponse])
def notifications(
    is_read: bool | None = None,
    created_after: datetime | None = Query(default=None, description="Only notifications created at or after this timestamp."),
    event_type: notification_service.AdminEvent | None = None,
    category: notification_service.NotificationCategory | None = None,
    payment_status: notification_service.PaymentStatusFilter | None = None,
    q: str | None = Query(default=None, max_length=100, description="Search title, message, names, plan and order."),
    recipient: AdminUser = Depends(get_current_admin_user),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return notification_service.list_notifications(
        db, AdminNotification, recipient.id, limit=page.limit, offset=page.offset, is_read=is_read,
        event_type=event_type, category=category, payment_status=payment_status, search=q, created_after=created_after,
    )


@router.get("/notifications/unread-count", response_model=UnreadCountResponse)
def unread_count(
    recipient: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> UnreadCountResponse:
    return UnreadCountResponse(unread_count=notification_service.unread_count(db, AdminNotification, recipient.id))


@router.patch("/notifications/read-all", response_model=MarkAllReadResponse)
def mark_all_read(
    recipient: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> MarkAllReadResponse:
    return MarkAllReadResponse(
        marked_read=notification_service.mark_all_notifications_read(db, AdminNotification, recipient.id)
    )


@router.get("/notifications/{notification_id}", response_model=AdminNotificationItemResponse)
def notification_details(
    notification_id: UUID,
    recipient: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AdminNotification:
    return notification_service.get_notification(db, AdminNotification, recipient.id, notification_id)


@router.patch("/notifications/{notification_id}/read", response_model=AdminNotificationResponse)
def mark_read(
    notification_id: UUID,
    recipient: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AdminNotification:
    return notification_service.mark_notification_read(db, AdminNotification, recipient.id, notification_id)
