import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING


from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Numeric, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.timezone import IST
from app.core.database import Base

if TYPE_CHECKING:
    from app.models.rental_order_item import RentalOrderItem
    from app.models.payment import Payment


class RentalOrder(Base):
    __tablename__ = "rental_orders"
    __table_args__ = (
        CheckConstraint("total_amount = rental_amount + security_deposit", name="ck_rental_orders_total"),
        Index("ix_rental_orders_student_created", "student_id", "created_at", "id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )

    order_number: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )

    start_date: Mapped[date] = mapped_column(Date, nullable=False)

    end_date: Mapped[date] = mapped_column(Date, nullable=False)

    total_amount: Mapped[Decimal] = mapped_column(Numeric(11, 2), nullable=False)

    rental_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    security_deposit: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        nullable=False,
        default=Decimal("0.00"),
    )

    # Where the equipment is shipped; nullable only for orders created before it was collected.
    shipping_address: Mapped[str | None] = mapped_column(Text, nullable=True)

    status: Mapped[str] = mapped_column(String(30), nullable=False, default="pending")
    payment_due: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())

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

    items: Mapped[list["RentalOrderItem"]] = relationship(
        "RentalOrderItem",
        back_populates="rental_order",
        cascade="all, delete-orphan",
    )
    payment: Mapped["Payment | None"] = relationship("Payment", viewonly=True)

    @property
    def duration_days(self) -> int:
        return (self.end_date - self.start_date).days + 1

    @property
    def payment_status(self) -> str:
        if self.payment:
            return self.payment.status
        if self.payment_due:
            return "unpaid"
        return "pending" if self.status == "pending" else "not_required"
