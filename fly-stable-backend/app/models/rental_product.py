import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base


class RentalProduct(Base):
    __tablename__ = "rental_products"
    __table_args__ = (
        CheckConstraint(
            "(deposit_required AND security_deposit > 0) OR (NOT deposit_required AND security_deposit = 0)",
            name="ck_rental_products_deposit",
        ),
        CheckConstraint("max_duration_days > 0", name="ck_rental_products_duration"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    product_code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)

    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    category: Mapped[str | None] = mapped_column(String(100), nullable=True)

    price_per_day: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    max_duration_days: Mapped[int | None] = mapped_column(Integer)

    security_deposit: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00")
    )
    deposit_required: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )

    @property
    def allows_no_deposit(self) -> bool:
        return self.product_code == "CX3-ASA" and self.deposit_required

    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    available_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    condition: Mapped[str | None] = mapped_column(String(50), nullable=True)

    status: Mapped[str] = mapped_column(String(30), nullable=False, default="active")

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"), nullable=True
    )

    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id"), nullable=True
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
