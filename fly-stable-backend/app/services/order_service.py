from collections import defaultdict
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.payment import Payment
from app.schemas.order import OrderStatusUpdate


def format_orders(db: Session, orders: list[Order]) -> list[dict]:
    """Attach items to orders with one query, however many orders there are."""
    items_by_order: dict[UUID, list[OrderItem]] = defaultdict(list)
    payment_status: dict[UUID, tuple[tuple, str]] = {}
    if orders:
        order_ids = [order.id for order in orders]
        items = db.scalars(
            select(OrderItem).where(OrderItem.order_id.in_(order_ids))
        )
        for item in items:
            items_by_order[item.order_id].append(item)
        # The order's payment status now: a paid or refunded payment settles it, otherwise the latest attempt.
        rank = {"paid": 2, "refunded": 1}
        for order_id, state, created_at in db.execute(
            select(Payment.order_id, Payment.status, Payment.created_at).where(Payment.order_id.in_(order_ids))
        ):
            current = payment_status.get(order_id)
            key = (rank.get(state, 0), created_at)
            if current is None or key > current[0]:
                payment_status[order_id] = (key, state)

    return [
        {
            "id": order.id,
            "user_id": order.user_id,
            "order_number": order.order_number,
            "total_amount": order.total_amount,
            "status": order.status,
            "created_at": order.created_at,
            "updated_at": order.updated_at,
            "items": items_by_order[order.id],
            "payment_status": payment_status[order.id][1] if order.id in payment_status else None,
        }
        for order in orders
    ]


def format_order(db: Session, order: Order) -> dict:
    return format_orders(db, [order])[0]


def list_user_orders(db: Session, user_id: UUID, limit: int | None = None, offset: int = 0) -> list[dict]:
    orders = list(
        db.scalars(
            select(Order)
            .where(Order.user_id == user_id)
            .order_by(Order.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return format_orders(db, orders)


def get_user_order(db: Session, user_id: UUID, order_id: UUID) -> dict:
    order = db.scalar(
        select(Order).where(
            Order.id == order_id,
            Order.user_id == user_id,
        )
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )
    return format_order(db, order)


def list_all_orders(db: Session, limit: int | None = None, offset: int = 0) -> list[dict]:
    orders = list(
        db.scalars(
            select(Order).order_by(Order.created_at.desc()).limit(limit).offset(offset)
        ).all()
    )
    return format_orders(db, orders)


def get_order(db: Session, order_id: UUID) -> dict:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )
    return format_order(db, order)


def update_order_status(
    db: Session,
    order_id: UUID,
    payload: OrderStatusUpdate,
) -> dict:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )

    if order.status in {"completed", "cancelled", "failed"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This order is already in a final state.",
        )

    if payload.status in {"confirmed", "processing", "completed"}:
        paid_payment = db.scalar(
            select(Payment).where(
                Payment.order_id == order.id,
                Payment.status == "paid",
            )
        )
        if paid_payment is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A successful payment is required for this status.",
            )

    order.status = payload.status
    try:
        db.commit()
        db.refresh(order)
        return format_order(db, order)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update order status.",
        )