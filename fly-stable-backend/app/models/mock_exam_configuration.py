import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class MockExamConfiguration(Base):
    """How a subject-wise mock exam is drawn: question count, time limit and question scope.

    New attempts copy these values when they start, so later edits never change an exam that is
    already running.
    """

    __tablename__ = "mock_exam_configurations"
    __table_args__ = (
        CheckConstraint(
            "total_questions BETWEEN 1 AND 500", name="ck_mock_exam_configurations_total_questions"
        ),
        CheckConstraint(
            "duration_minutes BETWEEN 1 AND 600", name="ck_mock_exam_configurations_duration"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)

    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, unique=True
    )

    # True for subjects such as Technical Subject: the student picks one book and every
    # question comes from that book only. False: questions come from the whole subject.
    per_book: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)

    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)


    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(IST),
        onupdate=lambda: datetime.now(IST),
    )
