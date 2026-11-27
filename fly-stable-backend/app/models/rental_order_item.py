import uuid
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.rental_product import RentalProduct

if TYPE_CHECKING:
    from app.models.rental_order import RentalOrder


class RentalOrderItem(Base):
    __tablename__ = "rental_order_items"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    rental_order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("rental_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("rental_products.id"),
        nullable=False,
        index=True,
    )

    quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    price_per_day: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        nullable=False,
    )

    total_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        nullable=False,
    )
    security_deposit: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))

    rental_order: Mapped["RentalOrder"] = relationship(
        "RentalOrder",
        back_populates="items",
    )
    product: Mapped[RentalProduct] = relationship(lazy="joined", viewonly=True)

    @property
    def product_name(self) -> str:
        return self.product.name

    @property
    def product_image_url(self) -> str | None:
        return self.product.image_url
