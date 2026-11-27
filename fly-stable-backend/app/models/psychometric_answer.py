import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.timezone import IST


class PsychometricAnswer(Base):
    __tablename__ = "psychometric_answers"
    __table_args__ = (
        UniqueConstraint(
            "attempt_id", "question_id", name="uq_psychometric_answers_attempt_question"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    attempt_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("psychometric_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("psychometric_questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    selected_option_key: Mapped[str | None] = mapped_column(String(20), nullable=True)
    answered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(IST)
    )
