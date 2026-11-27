import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, Time
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base


class MentorshipBooking(Base):
    """A student's mentorship session for a purpose, on a date and time (IST).

    The student's contact details and the purpose's name, description and price are copied at
    booking time, so later edits to the profile or the purpose do not change the record.
    """

    __tablename__ = "mentorship_bookings"
    __table_args__ = (Index("ix_mentorship_bookings_purpose_date", "purpose_id", "session_date"),)

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    purpose_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("mentorship_purposes.id"),
        nullable=False,
        index=True,
    )

    # Legacy: the mentor slot of bookings made with the former flow; NULL for new bookings.
    slot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("mentor_slots.id"),
        nullable=True,
        index=True,
    )

    student_name: Mapped[str] = mapped_column(String(150), nullable=False)
    student_email: Mapped[str] = mapped_column(String(255), nullable=False)
    student_mobile: Mapped[str | None] = mapped_column(String(20), nullable=True)

    purpose_name: Mapped[str] = mapped_column(String(150), nullable=False)
    purpose_description: Mapped[str] = mapped_column(Text, nullable=False)

    session_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)

    # The purpose's price at booking time.
    amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        nullable=False,
    )

    # "not_required" for bookings made with the purpose flow (no online payment); the other
    # values belong to bookings paid through Razorpay with the former flow.
    payment_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="not_required",
    )

    # pending, confirmed, unavailable (mentor not available: admin contacts the student),
    # completed or cancelled.
    booking_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="pending",
    )

    meeting_link: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    mentor_name: Mapped[str | None] = mapped_column(String(150))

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
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )

    @property
    def mentor(self) -> dict[str, str] | None:
        # The migration preserved the former mentor's name as the legacy booking's purpose name.
        name = self.mentor_name or (self.purpose_name if self.slot_id is not None else None)
        return {"name": name} if name else None
