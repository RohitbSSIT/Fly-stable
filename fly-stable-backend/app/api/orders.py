
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import (
    get_db,
    get_current_admin_user,
    get_current_student_user,
    Pagination,
    pagination,
)
from app.models.user import User
from app.schemas.order import OrderResponse, OrderStatusUpdate
from app.services import order_service


router = APIRouter(
    prefix="/api/orders",
    tags=["Orders"],
)


# =========================================================
# STUDENT API 1: LIST MY ORDERS
# GET /api/orders/mine
# =========================================================

@router.get("/mine", response_model=list[OrderResponse])
def list_my_orders(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return order_service.list_user_orders(db, current_user.id, limit=page.limit, offset=page.offset)


# =========================================================
# STUDENT API 2: GET MY ORDER
# GET /api/orders/mine/{order_id}
# =========================================================

@router.get("/mine/{order_id}", response_model=OrderResponse)
def get_my_order(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return order_service.get_user_order(db, current_user.id, order_id)


# =========================================================
# ADMIN API 3: LIST ALL ORDERS
# GET /api/orders/admin
# =========================================================

@router.get("/admin", response_model=list[OrderResponse])
def list_all_orders(
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_admin_user),
):
    return order_service.list_all_orders(db, limit=page.limit, offset=page.offset)


# =========================================================
# ADMIN API 4: GET ORDER BY ID
# GET /api/orders/admin/{order_id}
# =========================================================

@router.get("/admin/{order_id}", response_model=OrderResponse)
def get_order_by_id(
    order_id: UUID,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_admin_user),
):
    return order_service.get_order(db, order_id)


# =========================================================
# ADMIN API 5: UPDATE ORDER STATUS
# PATCH /api/orders/admin/{order_id}/status
# =========================================================

@router.patch("/admin/{order_id}/status", response_model=OrderResponse)
def update_order_status(
    order_id: UUID,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_admin_user),
):
    return order_service.update_order_status(db, order_id, payload)
