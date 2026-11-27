from uuid import UUID

from fastapi import APIRouter, Depends, Header, status
from sqlalchemy.orm import Session

from app.api.deps import (
    Pagination,
    get_current_admin_user,
    get_current_student_user,
    get_db,
    pagination,
)
from app.models.user import User
from app.schemas.order import OrderResponse
from app.schemas.subscription import (
    PlanCreate,
    PlanRequest,
    PlanResponse,
    PlanUpdate,
    SubscriptionResponse,
)
from app.services import subscription_service


router = APIRouter(tags=["Subscriptions"])


# Public: plans shown on the pricing page
@router.get("/api/plans", response_model=list[PlanResponse])
def list_plans(db: Session = Depends(get_db)):
    return subscription_service.list_active_plans(db)


# Student: create a pending order for a plan, then pay it with POST /api/payments/create-order
@router.post(
    "/api/subscriptions/checkout",
    response_model=OrderResponse,
    status_code=status.HTTP_201_CREATED,
)
def checkout(
    payload: PlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
    idempotency_key: UUID | None = Header(default=None),
):
    return subscription_service.create_checkout_order(db, current_user, payload.plan_id, idempotency_key)


@router.post(
    "/api/subscriptions/trial",
    response_model=SubscriptionResponse,
    status_code=status.HTTP_201_CREATED,
)
def start_trial(
    payload: PlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return subscription_service.start_trial(db, current_user, payload.plan_id)


@router.get("/api/subscriptions/mine", response_model=list[SubscriptionResponse])
def my_subscriptions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return subscription_service.list_user_subscriptions(db, current_user.id)


# Admin: plans and subscriptions
@router.get("/api/admin/plans", response_model=list[PlanResponse])
def admin_list_plans(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.list_all_plans(db)


@router.post(
    "/api/admin/plans",
    response_model=PlanResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_plan(
    payload: PlanCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.create_plan(db, payload)


@router.patch("/api/admin/plans/{plan_id}", response_model=PlanResponse)
def admin_update_plan(
    plan_id: UUID,
    payload: PlanUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.update_plan(db, plan_id, payload)


@router.get("/api/admin/subscriptions", response_model=list[SubscriptionResponse])
def admin_list_subscriptions(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.list_subscriptions(db, limit=page.limit, offset=page.offset)


@router.get("/api/admin/subscriptions/{subscription_id}", response_model=SubscriptionResponse)
def admin_get_subscription(
    subscription_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.get_subscription(db, subscription_id)


@router.post(
    "/api/admin/subscriptions/{subscription_id}/cancel",
    response_model=SubscriptionResponse,
)
def admin_cancel_subscription(
    subscription_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return subscription_service.cancel_subscription(db, subscription_id)
