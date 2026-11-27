from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import (
    Pagination,
    get_current_active_user,
    get_current_admin_user,
    get_db,
    pagination,
)
from app.models.user import User
from app.schemas.news import NewsCreate, NewsResponse, NewsUpdate
from app.services import news_service


router = APIRouter(
    prefix="/api/news",
    tags=["News"],
)


@router.post(
    "",
    response_model=NewsResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_news(
    payload: NewsCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return news_service.create_news(db, payload, current_user)


@router.get(
    "/admin",
    response_model=list[NewsResponse],
)
def list_all_news(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
    article_status: str | None = Query(default=None, alias="status"),
    page: Pagination = Depends(pagination),
):
    return news_service.list_all_news(db, article_status, limit=page.limit, offset=page.offset)


@router.get(
    "/admin/{news_id}",
    response_model=NewsResponse,
)
def get_news_by_id(
    news_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return news_service.get_news_by_id(db, news_id)


@router.patch(
    "/admin/{news_id}",
    response_model=NewsResponse,
)
def update_news(
    news_id: UUID,
    payload: NewsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return news_service.update_news(db, news_id, payload, current_user)


@router.delete(
    "/admin/{news_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_news(
    news_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    news_service.delete_news(db, news_id)


@router.get(
    "",
    response_model=list[NewsResponse],
)
def list_published_news(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
    category: str | None = Query(default=None, max_length=50),
    featured: bool | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    return news_service.list_published_news(
        db,
        category=category,
        featured=featured,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/slug/{slug}",
    response_model=NewsResponse,
)
def get_published_news_by_slug(
    slug: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return news_service.get_published_news_by_slug(db, slug)
