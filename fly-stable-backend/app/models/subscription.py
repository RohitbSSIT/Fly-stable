import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.timezone import IST
from app.models.subscription_plan import SubscriptionPlan


class Subscription(Base):
    """A period of paid (or trial) access for one user.

    Access is active while status is "active" and starts_at <= now < ends_at.
    """

    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_subscriptions_period"),
        CheckConstraint(
            "status IN ('active', 'cancelled')", name="ck_subscriptions_status"
        ),
        # A paid order activates at most one subscription (idempotent activation).
        Index("uq_subscriptions_order_id", "order_id", unique=True,
              postgresql_where=text("order_id IS NOT NULL")),
        # Each user can start one free trial.
        Index("uq_subscriptions_one_trial_per_user", "user_id", unique=True,
              postgresql_where=text("is_trial")),
        Index("ix_subscriptions_user_access", "user_id", "status", "ends_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subscription_plans.id"), nullable=False, index=True
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("orders.id"), nullable=True
    )
    is_trial: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
    # Loaded in one extra query per batch ("selectin"), so FOR UPDATE on subscriptions never locks plans.
    plan: Mapped[SubscriptionPlan] = relationship(lazy="selectin", viewonly=True)

    @property
    def plan_name(self) -> str:
        """The plan's name, also for plans that are no longer offered."""
        return self.plan.name
