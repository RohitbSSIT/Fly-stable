import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class MockExamAttempt(Base):
    """One sitting of a subject-wise mock exam with its own random question set.

    The question count and time limit are copied from the subject's configuration
    when the attempt starts. Results are stored once, when the attempt is finalized.
    """

    __tablename__ = "mock_exam_attempts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('in_progress', 'submitted', 'expired')", name="ck_mock_exam_attempts_status"
        ),
        # A student sits one mock exam at a time.
        Index(
            "uq_mock_exam_attempts_one_in_progress",
            "student_id",
            unique=True,
            postgresql_where=text("status = 'in_progress'"),
        ),
        Index("ix_mock_exam_attempts_student_created", "student_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )

    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id"), nullable=False, index=True
    )

    # Set when the exam was drawn from one book (Technical Subject).
    book_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("books.id"), nullable=True, index=True
    )

    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)

    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)

    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)

    # Answers are accepted until this time (started_at + duration_minutes).
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # in_progress, submitted (by the student) or expired (finalized when the time ran out).
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="in_progress")

    correct_answers: Mapped[int | None] = mapped_column(Integer, nullable=True)

    incorrect_answers: Mapped[int | None] = mapped_column(Integer, nullable=True)

    unanswered_questions: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Correct answers out of all questions in the paper, two decimal places.
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)

    time_taken_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )
