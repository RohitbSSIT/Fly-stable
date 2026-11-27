from decimal import Decimal
from hashlib import sha256
from json import dumps
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.timezone import today_ist
from app.models.rental_order import RentalOrder
from app.models.rental_order_item import RentalOrderItem
from app.models.rental_product import RentalProduct
from app.models.rental_status_history import RentalStatusHistory
from app.models.admin_user import AdminUser
from app.models.user import User
from app.services import notification_events, notification_service
from app.services.idempotency_service import reserve_student_request
from app.schemas.rental import (
    RentalOrderCreate, RentalProductCreate, RentalProductUpdate, RentalQuoteItem, RentalQuoteRequest, RentalQuoteResponse,
)


TRANSITIONS = {
    "confirmed": "shipped",
    "shipped": "returned",
}
ORDER_DETAILS = (selectinload(RentalOrder.items), joinedload(RentalOrder.payment))


def _configure_deposit(changes: dict, product: RentalProduct | None = None) -> None:
    amount = changes.get("security_deposit", product.security_deposit if product else Decimal("0.00"))
    required = changes.get("deposit_required")
    if required is None:
        required = amount > 0
    if required and amount <= 0:
        raise HTTPException(status_code=400, detail="A required deposit must be greater than zero.")
    changes["deposit_required"] = required
    changes["security_deposit"] = amount if required else Decimal("0.00")


def create_rental_product(
    db: Session,
    payload: RentalProductCreate,
    current_user: User,
) -> RentalProduct:
    if payload.available_quantity > payload.quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Available quantity cannot exceed total quantity.",
        )

    values = payload.model_dump()
    _configure_deposit(values)
    product = RentalProduct(
        **values,
        created_by=current_user.id,
        updated_by=current_user.id,
    )
    try:
        db.add(product)
        db.commit()
        db.refresh(product)
        return product
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Product code already exists.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create rental product.",
        )


def update_rental_product(
    db: Session,
    product_id: UUID,
    payload: RentalProductUpdate,
    current_user: User,
) -> RentalProduct:
    product = db.get(RentalProduct, product_id, with_for_update=True)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rental product not found.",
        )

    changes = payload.model_dump(exclude_unset=True)
    for field in ("name", "price_per_day", "security_deposit", "quantity", "available_quantity", "status"):
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=400, detail=f"{field} cannot be null.")
    if changes.keys() & {"security_deposit", "deposit_required"}:
        _configure_deposit(changes, product)
    new_quantity = changes.get("quantity", product.quantity)
    new_available_quantity = changes.get(
        "available_quantity",
        product.available_quantity,
    )
    if new_available_quantity > new_quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Available quantity cannot exceed total quantity.",
        )

    for field, value in changes.items():
        setattr(product, field, value)
    product.updated_by = current_user.id

    try:
        db.commit()
        db.refresh(product)
        return product
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update rental product.",
        )


def list_rental_products(db: Session) -> list[RentalProduct]:
    statement = (
        select(RentalProduct)
        .where(
            RentalProduct.status == "active",
            RentalProduct.available_quantity > 0,
        )
        .order_by(RentalProduct.name)
    )
    return list(db.scalars(statement).all())


def get_rental_product(db: Session, product_id: UUID) -> RentalProduct:
    product = db.get(RentalProduct, product_id)
    if product is None or product.status != "active":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rental product not found.",
        )
    return product


def _calculate_quote(
    db: Session, payload: RentalQuoteRequest, *, lock: bool = False,
) -> tuple[RentalQuoteResponse, dict[UUID, RentalProduct]]:
    if payload.start_date < today_ist():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Rental start date cannot be in the past.",
        )

    rental_days = (payload.end_date - payload.start_date).days + 1
    if rental_days < 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End date must be on or after the start date.",
        )

    product_ids = [item.product_id for item in payload.items]
    if len(product_ids) != len(set(product_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Each product can appear only once in an order.",
        )

    # Lock in a consistent order across bookings and returns.
    statement = select(RentalProduct).where(RentalProduct.id.in_(product_ids)).order_by(RentalProduct.id)
    products = {product.id: product for product in db.scalars(statement.with_for_update() if lock else statement)}
    items = []
    for item in payload.items:
        product = products.get(item.product_id)
        if product is None or product.status != "active":
            raise HTTPException(status_code=400, detail=f"Rental product unavailable: {item.product_id}")
        if product.available_quantity < item.quantity:
            raise HTTPException(status_code=400, detail=f"Insufficient stock for product {product.name}.")
        if product.max_duration_days is not None and rental_days > product.max_duration_days:
            raise HTTPException(status_code=400, detail=f"The selected duration exceeds the limit for {product.name}.")
        if product.price_per_day <= 0 or (product.deposit_required and product.security_deposit <= 0):
            raise HTTPException(status_code=409, detail=f"Rental pricing is unavailable for {product.name}.")
        if item.without_deposit and not product.allows_no_deposit:
            raise HTTPException(status_code=400, detail=f"The no-deposit option is unavailable for {product.name}.")
        charge = product.price_per_day * item.quantity * rental_days
        deposit = product.security_deposit * item.quantity if product.deposit_required and not item.without_deposit else Decimal("0.00")
        items.append(RentalQuoteItem(
            product_id=product.id, product_name=product.name, quantity=item.quantity,
            price_per_day=product.price_per_day, rental_amount=charge, security_deposit=deposit, total_amount=charge + deposit,
        ))
    rental_amount = sum(item.rental_amount for item in items)
    deposit = sum(item.security_deposit for item in items)
    if rental_amount > Decimal("99999999.99") or deposit > Decimal("99999999.99"):
        raise HTTPException(status_code=400, detail="Rental charges are outside the supported range.")
    quote_revision = sha256(dumps([
        payload.start_date.isoformat(), payload.end_date.isoformat(),
        [(str(item.product_id), item.quantity, str(item.price_per_day), str(item.security_deposit))
         for item in sorted(items, key=lambda entry: entry.product_id)],
    ]).encode()).hexdigest()
    return RentalQuoteResponse(
        start_date=payload.start_date, end_date=payload.end_date, duration_days=rental_days,
        rental_amount=rental_amount, security_deposit=deposit, total_amount=rental_amount + deposit,
        quote_revision=quote_revision, items=items,
    ), products


def quote_rental(db: Session, payload: RentalQuoteRequest) -> RentalQuoteResponse:
    quote, _ = _calculate_quote(db, payload)
    return quote


def create_rental_order(
    db: Session,
    payload: RentalOrderCreate,
    current_user: User,
    idempotency_key: UUID | None = None,
) -> RentalOrder:
    fingerprint_payload = payload.model_dump(mode="json", exclude={"duration_days", "quote_revision"})
    # Existing orders stored fingerprints without a deposit option.
    for item in fingerprint_payload["items"]:
        if item["without_deposit"] is None:
            del item["without_deposit"]
    if idempotency_key is None:
        fingerprint_payload["items"].sort(key=lambda item: item["product_id"])
        fingerprint_payload["shipping_address"] = payload.shipping_address.strip()
        idempotency_key = uuid5(NAMESPACE_URL, "flystable:rental:" + dumps(fingerprint_payload, sort_keys=True))
    try:
        order_id, replay = reserve_student_request(
            db, current_user.id, "rental_order", idempotency_key, fingerprint_payload,
        )
        if replay:
            return get_rental_order(db, order_id, current_user)
        if len(payload.shipping_address.strip()) < 10:
            raise HTTPException(status_code=422, detail="Provide a valid shipping address.")
        quote, products = _calculate_quote(db, payload, lock=True)
        if payload.quote_revision is not None and payload.quote_revision != quote.quote_revision:
            raise HTTPException(status_code=409, detail="Rental pricing changed. Review a new quote before confirming.")

        order = RentalOrder(
            id=order_id,
            student_id=current_user.id,
            order_number=f"RENT-{uuid4().hex.upper()}",
            start_date=quote.start_date,
            end_date=quote.end_date,
            total_amount=quote.total_amount,
            rental_amount=quote.rental_amount,
            security_deposit=quote.security_deposit,
            shipping_address=payload.shipping_address.strip(),
            status="confirmed",
            payment_due=True,
        )
        db.add(order)
        db.flush()
        _record_status(db, order, "confirmed", current_user, None, from_status=None)

        for item in quote.items:
            product = products[item.product_id]
            db.add(
                RentalOrderItem(
                    rental_order_id=order.id,
                    product_id=product.id,
                    quantity=item.quantity,
                    price_per_day=item.price_per_day,
                    total_amount=item.rental_amount,
                    security_deposit=item.security_deposit,
                )
            )
            product.available_quantity -= item.quantity

        notification_service.rental_event(db, order, current_user, list(products.values()))
        notification_events.rental_updated(db, order)
        db.commit()
        return get_rental_order(db, order.id, current_user)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create rental order.",
        )


def _record_status(
    db: Session,
    order: RentalOrder,
    to_status: str,
    changed_by: User | AdminUser | None,
    note: str | None,
    *,
    from_status: str | None,
) -> None:
    # Students and administrators are separate accounts, so each has its own column.
    db.add(
        RentalStatusHistory(
            rental_order_id=order.id,
            from_status=from_status,
            to_status=to_status,
            note=note,
            changed_by=changed_by.id if isinstance(changed_by, User) else None,
            changed_by_admin_id=changed_by.id if isinstance(changed_by, AdminUser) else None,
        )
    )


def _load_order(db: Session, order_id: UUID, *, lock: bool = False) -> RentalOrder:
    statement = select(RentalOrder).where(RentalOrder.id == order_id)
    order = db.scalar(statement.with_for_update() if lock else statement)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rental order not found.")
    return order


def _release_stock(db: Session, order: RentalOrder) -> None:
    items = sorted(order.items, key=lambda item: item.product_id)
    for item in items:
        product = db.scalar(
            select(RentalProduct).where(RentalProduct.id == item.product_id).with_for_update()
        )
        if product is not None:
            product.available_quantity = min(product.quantity, product.available_quantity + item.quantity)


def confirm_paid_rental(db: Session, order_id: UUID) -> None:
    order = _load_order(db, order_id, lock=True)
    if order.status != "pending":
        raise HTTPException(status_code=409, detail="Only pending rentals can be confirmed.")
    _record_status(db, order, "confirmed", None, None, from_status=order.status)
    order.status = "confirmed"
    notification_events.rental_updated(db, order)
    notification_service.rental_event(db, order, db.get(User, order.student_id))


def change_rental_status(
    db: Session, order_id: UUID, new_status: str, admin: AdminUser, note: str | None,
) -> RentalOrder:
    order = _load_order(db, order_id, lock=True)
    if new_status != TRANSITIONS.get(order.status):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {order.status} rental order cannot be marked {new_status}.",
        )
    try:
        if new_status == "returned":
            _release_stock(db, order)
        _record_status(db, order, new_status, admin, note, from_status=order.status)
        order.status = new_status
        student = db.get(User, order.student_id)
        notification_service.rental_event(db, order, student, actor_id=admin.id)
        notification_events.rental_updated(db, order)
        notification_service.rental_status_changed(
            db, student.email, student.name, order.order_number, new_status, note
        )
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update the rental order.",
        ) from exc
    return get_rental_order(db, order_id, admin)


def get_rental_order(db: Session, order_id: UUID, user: User) -> RentalOrder:
    order = db.scalar(
        select(RentalOrder).options(*ORDER_DETAILS).where(RentalOrder.id == order_id)
    )
    if order is None or (order.student_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rental order not found.")
    return order


def list_status_history(db: Session, order_id: UUID, user: User) -> list[RentalStatusHistory]:
    get_rental_order(db, order_id, user)
    return list(
        db.scalars(
            select(RentalStatusHistory)
            .where(RentalStatusHistory.rental_order_id == order_id)
            .order_by(RentalStatusHistory.created_at)
        ).all()
    )


def list_rental_orders(
    db: Session,
    order_status: str | None,
    student_id: UUID | None,
    limit: int | None,
    offset: int,
) -> list[RentalOrder]:
    statement = select(RentalOrder).options(*ORDER_DETAILS)
    if order_status not in (None, "all"):
        statement = statement.where(RentalOrder.status == order_status)
    if student_id is not None:
        statement = statement.where(RentalOrder.student_id == student_id)
    statement = statement.order_by(RentalOrder.created_at.desc(), RentalOrder.id).limit(limit).offset(offset)
    return list(db.scalars(statement).all())
