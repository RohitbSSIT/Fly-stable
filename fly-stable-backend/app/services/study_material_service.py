from uuid import UUID

from sqlalchemy.orm import Session

from app.models.book import Book
from app.models.study_material import StudyMaterial
from app.models.user import User
from app.repositories.module_repository import ModuleRepository
from app.repositories.study_material_repository import StudyMaterialRepository
from app.schemas.study_material import StudyMaterialCreate, StudyMaterialUpdate
from app.services.entitlement_service import (
    can_open_module,
    ensure_module_access,
    ensure_study_material_access,
)


class StudyMaterialService:
    """Handles study-material business logic."""

    def __init__(self, db: Session):
        self.db = db
        self.material_repository = StudyMaterialRepository(db)
        self.module_repository = ModuleRepository(db)

    def get_published_materials(
        self,
        module_id: UUID,
        user: User | None,
    ) -> list[StudyMaterial]:
        """List materials only when the parent book and module allow access."""
        module = self.module_repository.get_by_id(module_id)

        if module is None or not module.is_published:
            raise LookupError("Module not found.")

        materials = self.material_repository.get_published_by_module(module_id)
        if can_open_module(self.db, user, module):
            return materials
        book = self.db.get(Book, module.book_id)
        if not book.is_free:
            ensure_module_access(self.db, user, module)
        return [material for material in materials if material.is_free]

    def get_public_material(self, material_id: UUID, user: User | None) -> StudyMaterial:
        material = self.material_repository.get_by_id(material_id)

        if material is None or not material.is_published:
            raise LookupError("Study material not found.")

        module = self.module_repository.get_by_id(material.module_id)

        if module is None or not module.is_published:
            raise LookupError("Study material not found.")

        ensure_study_material_access(self.db, user, material)
        return material

    def create_material(
        self,
        module_id: UUID,
        material_data: StudyMaterialCreate,
        current_user_id: UUID,
    ) -> StudyMaterial:
        module = self.module_repository.get_by_id(module_id)

        if module is None:
            raise LookupError("Module not found.")

        material = StudyMaterial(
            module_id=module_id,
            created_by=current_user_id,
            updated_by=current_user_id,
            **material_data.model_dump(),
        )

        self.material_repository.add(material)
        self.db.commit()
        self.db.refresh(material)

        return material

    def get_admin_materials_by_module(
        self,
        module_id: UUID,
    ) -> list[StudyMaterial]:
        module = self.module_repository.get_by_id(module_id)

        if module is None:
            raise LookupError("Module not found.")

        return self.material_repository.get_all_by_module(module_id)

    def get_admin_material(self, material_id: UUID) -> StudyMaterial:
        material = self.material_repository.get_by_id(material_id)

        if material is None:
            raise LookupError("Study material not found.")

        return material

    def update_material(
        self,
        material_id: UUID,
        material_data: StudyMaterialUpdate,
        current_user_id: UUID,
    ) -> StudyMaterial:
        material = self.get_admin_material(material_id)

        update_data = material_data.model_dump(exclude_unset=True)

        if not update_data:
            raise ValueError("At least one field must be provided.")

        for field, value in update_data.items():
            setattr(material, field, value)

        material.updated_by = current_user_id

        self.db.commit()
        self.db.refresh(material)

        return material

    def delete_material(self, material_id: UUID) -> None:
        material = self.get_admin_material(material_id)

        self.material_repository.delete(material)
        self.db.commit()
  