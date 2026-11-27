from datetime import datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.book import Book
from app.models.entitlement import Entitlement
from app.models.module import Module
from app.models.order_item import OrderItem
from app.models.study_material import StudyMaterial
from app.models.user import User
from app.schemas.entitlement import EntitlementCreate, EntitlementUpdate
from app.models.order import Order
from app.models.payment import Payment
from app.services.mentorship_service import mark_order_bookings_paid, refund_order_bookings
from app.services.subscription_service import (
    activate_order_subscriptions,
    cancel_order_subscriptions,
    has_active_subscription,
)


# These are the purchasable learning-content models in this application.
# Rental orders have separate order-item tables and are intentionally excluded.
PURCHASABLE_ITEM_TYPES = frozenset(
    {"book", "mock_exam", "module", "study_material"}
)


def grant_entitlement(
    db: Session,
    user_id: UUID,
    item_type: str,
    item_id: UUID,
    source: str = "purchase",
) -> Entitlement:
    now = datetime.now(IST)
    existing = db.scalar(
        select(Entitlement).where(
            Entitlement.user_id == user_id,
            Entitlement.item_type == item_type,
            Entitlement.item_id == item_id,
            *_active_entitlement_filter(now),
        )
    )
    if existing is not None:
        return existing

    entitlement = Entitlement(
        user_id=user_id,
        item_type=item_type,
        item_id=item_id,
        source=source,
        starts_at=now,
        status="active",
    )
    db.add(entitlement)
    db.flush()
    return entitlement


def grant_order_entitlements(
    db: Session,
    user_id: UUID,
    order_id: UUID,
) -> list[Entitlement]:
    # Serialize grants for a student so simultaneous paid orders cannot create
    # duplicate active access rows for the same learning item.
    db.scalar(
        select(User.id).where(User.id == user_id).with_for_update(key_share=True)
    )
    items = db.scalars(
        select(OrderItem).where(OrderItem.order_id == order_id)
    ).all()

    activate_order_subscriptions(db, user_id, order_id)
    mark_order_bookings_paid(db, order_id)

    entitlements = []
    for item in items:
        if item.item_type not in PURCHASABLE_ITEM_TYPES:
            continue
        entitlements.append(
            grant_entitlement(
                db,
                user_id=user_id,
                item_type=item.item_type,
                item_id=item.item_id,
                source="purchase",
            )
        )
    return entitlements


def revoke_order_access(db: Session, user_id: UUID, order_id: UUID) -> None:
    """Withdraw what a refunded order granted (caller commits).

    A purchased item stays unlocked if another paid order of the student also contains it.
    """
    db.scalar(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    cancel_order_subscriptions(db, order_id)
    refund_order_bookings(db, order_id)

    items = db.scalars(
        select(OrderItem).where(
            OrderItem.order_id == order_id, OrderItem.item_type.in_(PURCHASABLE_ITEM_TYPES)
        )
    ).all()
    for item in items:
        still_paid = db.scalar(
            select(OrderItem.id)
            .join(Order, Order.id == OrderItem.order_id)
            .join(Payment, Payment.order_id == Order.id)
            .where(
                Order.user_id == user_id,
                Order.id != order_id,
                Payment.status == "paid",
                OrderItem.item_type == item.item_type,
                OrderItem.item_id == item.item_id,
            )
            .limit(1)
        )
        if still_paid:
            continue
        for entitlement in db.scalars(
            select(Entitlement).where(
                Entitlement.user_id == user_id,
                Entitlement.item_type == item.item_type,
                Entitlement.item_id == item.item_id,
                Entitlement.source == "purchase",
                Entitlement.status == "active",
            )
        ):
            entitlement.status = "revoked"


def _active_entitlement_filter(now: datetime):
    return (
        Entitlement.status == "active",
        Entitlement.starts_at <= now,
        Entitlement.expires_at.is_(None) | (Entitlement.expires_at > now),
    )


def can_access(db: Session, user: User, items: list[tuple[str, UUID]]) -> bool:
    """True for admins, users with an active subscription, or an entitlement to any item."""
    if user.role == "admin" or has_active_subscription(db, user.id):
        return True
    conditions = [
        (Entitlement.item_type == item_type) & (Entitlement.item_id == item_id)
        for item_type, item_id in items
    ]
    return db.scalar(
        select(Entitlement.id)
        .where(
            Entitlement.user_id == user.id,
            *_active_entitlement_filter(datetime.now(IST)),
            or_(*conditions),
        )
        .limit(1)
    ) is not None


def ensure_access(
    db: Session, user: User | None, *, is_free: bool, items: list[tuple[str, UUID]]
) -> None:
    """Raise 401/403 unless the content is free or the user may open paid content."""
    if is_free:
        return
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in to open paid content.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not can_access(db, user, items):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This content needs an active subscription.",
        )


def _module_scope(db: Session, module: Module) -> tuple[bool, list[tuple[str, UUID]]]:
    """Whether the module is free, and the purchasable items that unlock it when it is paid.

    Both its chapter and parent book must be free. A paid chapter opens with an active plan or an
    entitlement to the module, its book or its subject (see can_access).
    """
    book_scope = db.execute(
        select(Book.subject_id, Book.is_free).where(Book.id == module.book_id)
    ).one()
    subject_id, book_is_free = book_scope
    return module.is_free and book_is_free, [
        ("module", module.id),
        ("book", module.book_id),
        ("subject", subject_id),
    ]


def can_open_module(db: Session, user: User | None, module: Module) -> bool:
    is_free, items = _module_scope(db, module)
    return is_free or (user is not None and can_access(db, user, items))


def ensure_module_access(db: Session, user: User | None, module: Module) -> None:
    is_free, items = _module_scope(db, module)
    ensure_access(db, user, is_free=is_free, items=items)


def ensure_book_content_access(db: Session, user: User | None, book: Book) -> None:
    """Direct book content follows the book's Free/Paid setting."""
    ensure_access(
        db,
        user,
        is_free=book.is_free,
        items=[("book", book.id), ("subject", book.subject_id)],
    )


def ensure_study_material_access(
    db: Session, user: User | None, material: StudyMaterial
) -> None:
    module = db.get(Module, material.module_id)
    _, items = _module_scope(db, module)
    book = db.get(Book, module.book_id)
    ensure_access(
        db,
        user,
        is_free=book.is_free and material.is_free,
        items=[("study_material", material.id), *items],
    )


def list_user_entitlements(
    db: Session,
    user_id: UUID,
    active_only: bool = False,
) -> list[Entitlement]:
    statement = select(Entitlement).where(Entitlement.user_id == user_id)
    if active_only:
        statement = statement.where(*_active_entitlement_filter(datetime.now(IST)))
    statement = statement.order_by(Entitlement.starts_at.desc())
    return list(db.scalars(statement).all())


def get_user_entitlement(
    db: Session,
    user_id: UUID,
    entitlement_id: UUID,
) -> Entitlement:
    entitlement = db.scalar(
        select(Entitlement).where(
            Entitlement.id == entitlement_id,
            Entitlement.user_id == user_id,
        )
    )
    if entitlement is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Entitlement not found.",
        )
    return entitlement


def list_entitlements(
    db: Session,
    user_id: UUID | None = None,
    item_type: str | None = None,
    entitlement_status: str | None = None,
    limit: int | None = None,
    offset: int = 0,
) -> list[Entitlement]:
    statement = select(Entitlement)
    if user_id is not None:
        statement = statement.where(Entitlement.user_id == user_id)
    if item_type is not None:
        statement = statement.where(Entitlement.item_type == item_type)
    if entitlement_status is not None:
        statement = statement.where(Entitlement.status == entitlement_status)
    statement = statement.order_by(Entitlement.starts_at.desc()).limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def create_entitlement(
    db: Session,
    payload: EntitlementCreate,
) -> Entitlement:
    entitlement = Entitlement(**payload.model_dump())
    try:
        db.add(entitlement)
        db.commit()
        db.refresh(entitlement)
        return entitlement
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Could not create entitlement. "
                "Check that the referenced user exists and the data is valid."
            ),
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while creating entitlement.",
        )


def get_entitlement(db: Session, entitlement_id: UUID) -> Entitlement:
    entitlement = db.get(Entitlement, entitlement_id)
    if entitlement is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Entitlement not found.",
        )
    return entitlement


def update_entitlement(
    db: Session,
    entitlement_id: UUID,
    payload: EntitlementUpdate,
) -> Entitlement:
    entitlement = get_entitlement(db, entitlement_id)
    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least one field to update.",
        )

    for field, value in update_data.items():
        setattr(entitlement, field, value)

    if (
        entitlement.expires_at is not None
        and entitlement.starts_at >= entitlement.expires_at
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="expires_at must be later than starts_at.",
        )

    try:
        db.commit()
        db.refresh(entitlement)
        return entitlement
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while updating entitlement.",
        )
