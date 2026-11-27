import uuid

from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class MockExamQuestion(Base):
    __tablename__ = "mock_exam_questions"

    exam_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("mock_exams.id", ondelete="CASCADE"),
        primary_key=True,
    )

    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("questions.id", ondelete="CASCADE"),
        primary_key=True,
    )

    question_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
