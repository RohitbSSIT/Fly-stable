import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class MockExamAttemptQuestion(Base):
    """A question drawn into an attempt, in the order the student sees it, and their answer."""

    __tablename__ = "mock_exam_attempt_questions"
    __table_args__ = (
        UniqueConstraint("attempt_id", "question_id", name="uq_mock_exam_attempt_questions_question"),
        UniqueConstraint("attempt_id", "question_order", name="uq_mock_exam_attempt_questions_order"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("mock_exam_attempts.id", ondelete="CASCADE"), nullable=False
    )

    # Questions used in an attempt are deactivated rather than deleted (see the admin service).
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("questions.id"), nullable=False, index=True
    )

    question_order: Mapped[int] = mapped_column(Integer, nullable=False)

    # The question's option IDs in the shuffled order shown to the student.
    option_order: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)

    selected_option_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("question_options.id", ondelete="SET NULL"), nullable=True
    )

    # The answer key and the verdict, stored when the attempt is finalized so results and the
    # review never change if the question is edited later.
    correct_option_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("question_options.id", ondelete="SET NULL"), nullable=True
    )

    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
