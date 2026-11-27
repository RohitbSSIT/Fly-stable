from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.study_material import StudyMaterial


class StudyMaterialRepository:
    """Handles database queries and persistence for study materials."""

    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, material_id: UUID) -> StudyMaterial | None:
        return self.db.get(StudyMaterial, material_id)

    def get_by_module_and_id(
        self,
        module_id: UUID,
        material_id: UUID,
    ) -> StudyMaterial | None:
        statement = select(StudyMaterial).where(
            StudyMaterial.module_id == module_id,
            StudyMaterial.id == material_id,
        )
        return self.db.scalar(statement)

    def get_published_by_module(
        self,
        module_id: UUID,
    ) -> list[StudyMaterial]:
        statement = (
            select(StudyMaterial)
            .where(
                StudyMaterial.module_id == module_id,
                StudyMaterial.is_published.is_(True),
            )
            .order_by(StudyMaterial.display_order.asc())
        )
        return list(self.db.scalars(statement).all())

    def get_all_by_module(
        self,
        module_id: UUID,
    ) -> list[StudyMaterial]:
        statement = (
            select(StudyMaterial)
            .where(StudyMaterial.module_id == module_id)
            .order_by(StudyMaterial.display_order.asc())
        )
        return list(self.db.scalars(statement).all())

    def add(self, material: StudyMaterial) -> StudyMaterial:
        self.db.add(material)
        self.db.flush()
        return material

    def delete(self, material: StudyMaterial) -> None:
        self.db.delete(material)
