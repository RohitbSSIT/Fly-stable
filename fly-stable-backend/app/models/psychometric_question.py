import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class PsychometricQuestion(Base):
    __tablename__ = "psychometric_questions"
    __table_args__ = (
        UniqueConstraint(
            "assessment_id", "question_order", name="uq_psychometric_questions_order"
        ),
        CheckConstraint("marks > 0 AND marks <= 100", name="ck_psychometric_questions_marks"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("psychometric_assessments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[list[dict[str, str]]] = mapped_column(JSON, nullable=False)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    correct_option_key: Mapped[str | None] = mapped_column(String(20), nullable=True)
    marks: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("1"), server_default="1")
    question_order: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )
