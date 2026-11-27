from datetime import datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.models.news import News
from app.models.user import User
from app.schemas.news import NewsCreate, NewsUpdate


_VALID_STATUSES = {"draft", "published", "archived"}


def create_news(db: Session, payload: NewsCreate, current_user: User) -> News:
    data = payload.model_dump(mode="json")
    if data["status"] not in _VALID_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid news status.",
        )

    if data["status"] == "published" and data["published_at"] is None:
        data["published_at"] = datetime.now(IST)

    news = News(**data, created_by=current_user.id, updated_by=current_user.id)
    try:
        db.add(news)
        db.commit()
        db.refresh(news)
        return news
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A news article with this slug already exists.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create news article.",
        )


def list_all_news(
    db: Session, article_status: str | None = None, limit: int | None = None, offset: int = 0
) -> list[News]:
    statement = select(News)
    if article_status is not None:
        if article_status not in _VALID_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid news status filter.",
            )
        statement = statement.where(News.status == article_status)

    statement = statement.order_by(News.created_at.desc()).limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def get_news_by_id(db: Session, news_id: UUID) -> News:
    news = db.get(News, news_id)
    if news is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="News article not found.",
        )
    return news


def update_news(
    db: Session,
    news_id: UUID,
    payload: NewsUpdate,
    current_user: User,
) -> News:
    news = get_news_by_id(db, news_id)
    changes = payload.model_dump(exclude_unset=True, mode="json")
    new_status = changes.get("status", news.status)
    if new_status not in _VALID_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid news status.",
        )

    if new_status == "published":
        changes["published_at"] = changes.get(
            "published_at",
            news.published_at or datetime.now(IST),
        )

    for field, value in changes.items():
        setattr(news, field, value)
    news.updated_by = current_user.id

    try:
        db.commit()
        db.refresh(news)
        return news
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A news article with this slug already exists.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update news article.",
        )


def delete_news(db: Session, news_id: UUID) -> None:
    news = get_news_by_id(db, news_id)
    try:
        db.delete(news)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not delete news article.",
        )


def list_published_news(
    db: Session,
    category: str | None = None,
    featured: bool | None = None,
    search: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> list[News]:
    now = datetime.now(IST)
    statement = select(News).where(
        News.status == "published",
        or_(News.published_at.is_(None), News.published_at <= now),
    )
    if category:
        statement = statement.where(News.category == category)
    if featured is not None:
        statement = statement.where(News.is_featured == featured)
    if search:
        term = f"%{search.strip()}%"
        statement = statement.where(
            or_(
                News.title.ilike(term),
                News.description.ilike(term),
                News.content.ilike(term),
            )
        )

    statement = (
        statement.order_by(News.is_featured.desc(), News.published_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(statement).all())


def get_published_news_by_slug(db: Session, slug: str) -> News:
    now = datetime.now(IST)
    news = db.scalar(
        select(News).where(
            News.slug == slug,
            News.status == "published",
            or_(News.published_at.is_(None), News.published_at <= now),
        )
    )
    if news is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Published news article not found.",
        )
    return news
