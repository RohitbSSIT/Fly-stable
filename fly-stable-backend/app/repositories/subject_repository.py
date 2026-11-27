from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.subject import Subject


class SubjectRepository:
    """Handles database queries and persistence for subjects."""

    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, subject_id: UUID) -> Subject | None:
        return self.db.get(Subject, subject_id)

    def get_active_subjects(self) -> list[Subject]:
        statement = (
            select(Subject)
            .where(Subject.is_active.is_(True))
            .order_by(Subject.display_order, Subject.name)
        )
        return list(self.db.scalars(statement).all())

    def get_all_subjects(self) -> list[Subject]:
        statement = select(Subject).order_by(
            Subject.display_order,
            Subject.name,
        )
        return list(self.db.scalars(statement).all())

    def add(self, subject: Subject) -> Subject:
        self.db.add(subject)
        self.db.flush()
        return subject
