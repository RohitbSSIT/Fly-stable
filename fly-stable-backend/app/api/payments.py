
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, status
from starlette.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.deps import (
    get_db,
    get_current_admin_user,
    get_current_student_user,
    Pagination,
    pagination,
)
from app.models.user import User
from app.schemas.payment import (
    PaymentCreateRequest,
    PaymentRefundRequest,
    PaymentVerificationRequest,
    PaymentResponse,
    PaymentCheckoutResponse,
    PaymentVerificationResponse,
)
from app.services import payment_service

router = APIRouter(
    prefix="/api/payments",
    tags=["Payments"],
)


# =========================================================
# STUDENT API 1: CREATE RAZORPAY ORDER
# POST /api/payments/create-order
# =========================================================

@router.post(
    "/create-order",
    response_model=PaymentCheckoutResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_payment_order(
    payload: PaymentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return payment_service.create_payment_order(db, payload, current_user)


# =========================================================
# STUDENT API 2: VERIFY PAYMENT
# POST /api/payments/verify
# =========================================================

@router.post(
    "/verify",
    response_model=PaymentVerificationResponse,
)
def verify_payment(
    payload: PaymentVerificationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return payment_service.verify_payment(db, payload, current_user)


# =========================================================
# STUDENT API 3: LIST MY PAYMENTS
# GET /api/payments/mine
# =========================================================

@router.get(
    "/mine",
    response_model=list[PaymentResponse],
)
def list_my_payments(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return payment_service.list_user_payments(db, current_user.id, limit=page.limit, offset=page.offset)


# =========================================================
# STUDENT API 4: GET MY PAYMENT
# GET /api/payments/mine/{payment_id}
# =========================================================

@router.get(
    "/mine/{payment_id}",
    response_model=PaymentResponse,
)
def get_my_payment(
    payment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return payment_service.get_user_payment(
        db,
        current_user.id,
        payment_id,
    )


# =========================================================
# ADMIN API 5: LIST ALL PAYMENTS
# GET /api/payments/admin
# =========================================================

@router.get(
    "/admin",
    response_model=list[PaymentResponse],
)
def list_all_payments(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_admin_user),
):
    return payment_service.list_all_payments(db, limit=page.limit, offset=page.offset)


# =========================================================
# ADMIN API 6: REFUND A PAYMENT IN FULL
# POST /api/payments/admin/{payment_id}/refund
# =========================================================

@router.post(
    "/admin/{payment_id}/refund",
    response_model=PaymentResponse,
)
def refund_payment(
    payment_id: UUID,
    payload: PaymentRefundRequest,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_admin_user),
):
    return payment_service.refund_payment(db, payment_id, payload.reason.strip())


# =========================================================
# RAZORPAY WEBHOOK (no login: authenticated by its signature)
# POST /api/payments/webhook
# =========================================================

@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    db: Session = Depends(get_db),
    x_razorpay_signature: str | None = Header(default=None),
    x_razorpay_event_id: str | None = Header(default=None),
):
    # The signature covers the exact raw body, so read it before any parsing.
    raw_body = await request.body()
    return await run_in_threadpool(
        payment_service.handle_razorpay_webhook,
        db,
        raw_body,
        x_razorpay_signature,
        x_razorpay_event_id,
    )
