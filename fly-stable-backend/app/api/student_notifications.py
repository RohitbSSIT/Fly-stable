from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import Pagination, get_current_student_user, get_db, pagination
from app.models.student_notification import StudentNotification
from app.models.user import User
from app.schemas.notification import MarkAllReadResponse, NotificationResponse, UnreadCountResponse
from app.services import notification_service

router = APIRouter(prefix="/api/student/notifications", tags=["Student Notifications"])


@router.get("", response_model=list[NotificationResponse])
def list_notifications(
    is_read: bool | None = None,
    created_after: datetime | None = Query(default=None, description="Only notifications created at or after this timestamp."),
    event_type: notification_service.StudentEvent | None = None,
    category: notification_service.NotificationCategory | None = None,
    payment_status: notification_service.PaymentStatusFilter | None = None,
    q: str | None = Query(default=None, max_length=100, description="Search title, message, names, plan and order."),
    recipient: User = Depends(get_current_student_user),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    return notification_service.list_notifications(
        db, StudentNotification, recipient.id, limit=page.limit, offset=page.offset,
        is_read=is_read, event_type=event_type, category=category, payment_status=payment_status, search=q,
        created_after=created_after,
    )


@router.get("/unread-count", response_model=UnreadCountResponse)
def unread_count(recipient: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    return UnreadCountResponse(unread_count=notification_service.unread_count(db, StudentNotification, recipient.id))


@router.patch("/read-all", response_model=MarkAllReadResponse)
def mark_all_read(recipient: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    return MarkAllReadResponse(
        marked_read=notification_service.mark_all_notifications_read(db, StudentNotification, recipient.id)
    )


@router.get("/{notification_id}", response_model=NotificationResponse)
def notification_details(
    notification_id: UUID, recipient: User = Depends(get_current_student_user), db: Session = Depends(get_db),
):
    return notification_service.get_notification(db, StudentNotification, recipient.id, notification_id)


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def mark_read(
    notification_id: UUID, recipient: User = Depends(get_current_student_user), db: Session = Depends(get_db),
):
    return notification_service.mark_notification_read(db, StudentNotification, recipient.id, notification_id)
