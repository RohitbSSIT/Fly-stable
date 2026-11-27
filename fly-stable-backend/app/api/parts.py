"""Admin: optional parts of a book (Book -> Part -> Modules)."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_db
from app.models.book import Book
from app.models.module import Module
from app.models.part import Part
from app.schemas.part import PartCreate, PartResponse, PartUpdate

router = APIRouter(tags=["Admin - Parts"], dependencies=[Depends(get_current_admin_user)])


def _part(db: Session, part_id: UUID) -> Part:
    part = db.get(Part, part_id)
    if part is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Part not found.")
    return part


def _book(db: Session, book_id: UUID) -> Book:
    book = db.get(Book, book_id)
    if book is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return book


@router.get("/api/admin/books/{book_id}/parts", response_model=list[PartResponse])
def list_parts(book_id: UUID, db: Session = Depends(get_db)):
    _book(db, book_id)
    return db.scalars(select(Part).where(Part.book_id == book_id).order_by(Part.display_order, Part.title)).all()


@router.post("/api/admin/books/{book_id}/parts", response_model=PartResponse, status_code=status.HTTP_201_CREATED)
def create_part(book_id: UUID, payload: PartCreate, db: Session = Depends(get_db)):
    _book(db, book_id)
    part = Part(book_id=book_id, **payload.model_dump())
    db.add(part)
    db.commit()
    db.refresh(part)
    return part


@router.put("/api/admin/parts/{part_id}", response_model=PartResponse)
def update_part(part_id: UUID, payload: PartUpdate, db: Session = Depends(get_db)):
    part = _part(db, part_id)
    updates = {field: value for field, value in payload.model_dump(exclude_unset=True).items() if value is not None}
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Send a title or a display order.")
    for field, value in updates.items():
        setattr(part, field, value)
    db.commit()
    db.refresh(part)
    return part


@router.delete("/api/admin/parts/{part_id}")
def delete_part(part_id: UUID, db: Session = Depends(get_db)):
    """Delete a part. Its modules are kept and move directly under the book."""
    part = _part(db, part_id)
    moved = db.execute(update(Module).where(Module.part_id == part.id).values(part_id=None)).rowcount
    db.delete(part)
    db.commit()
    return {"message": "Part deleted.", "modules_moved_to_book": moved}
