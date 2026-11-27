import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import IST
from app.core.database import Base


class ExamAttempt(Base):
    __tablename__ = "exam_attempts"
    __table_args__ = (
        # A student has at most one unfinished attempt per exam.
        Index(
            "uq_exam_attempts_one_in_progress",
            "exam_id",
            "student_id",
            unique=True,
            postgresql_where=text("status = 'in_progress'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    exam_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("mock_exams.id"), nullable=False, index=True
    )

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        nullable=False,
        default=lambda: datetime.now(IST),
    )

    # Answers are accepted until this time (started_at + the exam's duration).
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    score: Mapped[int | None] = mapped_column(Integer, nullable=True)

    total_marks: Mapped[int | None] = mapped_column(Integer, nullable=True)

    percentage: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)

    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="in_progress"
    )

    is_passed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
    )
