import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class PsychometricAssessment(Base):
    __tablename__ = "psychometric_assessments"
    __table_args__ = (
        CheckConstraint(
            "assessment_type IN ('physics', 'mathematics', 'personality') OR "
            "(assessment_type = 'physics_math' AND NOT is_published)",
            name="ck_psychometric_assessments_type",
        ),
        CheckConstraint(
            "duration_minutes BETWEEN 1 AND 600",
            name="ck_psychometric_assessments_duration",
        ),
        CheckConstraint("total_questions BETWEEN 1 AND 10000", name="ck_psychometric_assessments_question_count"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    assessment_type: Mapped[str] = mapped_column(String(30), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    total_questions: Mapped[int | None] = mapped_column(Integer)
    scoring_rules: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    provider_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_published: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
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
