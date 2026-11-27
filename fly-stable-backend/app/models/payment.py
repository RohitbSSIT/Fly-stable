import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("(order_id IS NULL) <> (rental_order_id IS NULL)", name="ck_payments_one_order"),
        Index("ix_payments_status_paid_at", "status", "paid_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    order_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("orders.id"),
        nullable=True,
        index=True,
    )
    rental_order_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("rental_orders.id"), unique=True
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    provider: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="razorpay",
    )

    provider_order_id: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
        unique=True,
    )

    provider_payment_id: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
        unique=True,
    )

    amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="pending",
    )

    paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Full refund made by an admin through the Razorpay Refund API.
    refund_id: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
        unique=True,
    )

    refund_reason: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    refunded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
