# app/api/entitlements.py

# =========================================================
# 1. IMPORTS
# =========================================================

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_student_user,
    get_current_admin_user,
    Pagination,
    pagination,
)
from app.core.database import get_db
from app.schemas.entitlement import (
    EntitlementCreate,
    EntitlementUpdate,
    EntitlementResponse,
)
from app.services import entitlement_service


# =========================================================
# 2. ROUTER CONFIGURATION
# =========================================================

router = APIRouter(
    prefix="/api/entitlements",
    tags=["Entitlements"],
)


# =========================================================
# 3. STUDENT API 1: GET MY ENTITLEMENTS
#    GET /api/entitlements/mine
# =========================================================

@router.get(
    "/mine",
    response_model=list[EntitlementResponse],
)
def get_my_entitlements(
    active_only: bool = Query(default=False),
    current_user=Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    """
    Return entitlements belonging to the logged-in student.

    active_only=true returns only entitlements that are active,
    have started, and have not expired.
    """

    return entitlement_service.list_user_entitlements(
        db,
        current_user.id,
        active_only,
    )


# =========================================================
# 4. STUDENT API 2: GET MY ENTITLEMENT BY ID
#    GET /api/entitlements/mine/{entitlement_id}
# =========================================================

@router.get(
    "/mine/{entitlement_id}",
    response_model=EntitlementResponse,
)
def get_my_entitlement(
    entitlement_id: UUID,
    current_user=Depends(get_current_student_user),
    db: Session = Depends(get_db),
):
    """
    Return one entitlement only if it belongs to the logged-in student.
    """

    return entitlement_service.get_user_entitlement(
        db,
        current_user.id,
        entitlement_id,
    )


# =========================================================
# 5. ADMIN API 1: GET ALL ENTITLEMENTS
#    GET /api/entitlements/admin
# =========================================================

@router.get(
    "/admin",
    response_model=list[EntitlementResponse],
)
def get_all_entitlements(
    user_id: UUID | None = Query(default=None),
    item_type: str | None = Query(default=None),
    entitlement_status: str | None = Query(
        default=None,
        alias="status",
    ),
    _current_admin=Depends(get_current_admin_user),
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
):
    """
    Return all entitlements.

    Optional filters:
    - user_id
    - item_type
    - status
    """

    return entitlement_service.list_entitlements(
        db,
        user_id=user_id,
        item_type=item_type,
        entitlement_status=entitlement_status,
        limit=page.limit, offset=page.offset,
    )


# =========================================================
# 6. ADMIN API 2: CREATE ENTITLEMENT
#    POST /api/entitlements/admin
# =========================================================

@router.post(
    "/admin",
    response_model=EntitlementResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_entitlement(
    payload: EntitlementCreate,
    _current_admin=Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Grant a student access to a product, course, or other item.

    Only admins can create entitlements.
    """

    return entitlement_service.create_entitlement(db, payload)


# =========================================================
# 7. ADMIN API 3: GET ENTITLEMENT BY ID
#    GET /api/entitlements/admin/{entitlement_id}
# =========================================================

@router.get(
    "/admin/{entitlement_id}",
    response_model=EntitlementResponse,
)
def get_entitlement_by_id(
    entitlement_id: UUID,
    _current_admin=Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve any entitlement by ID. Admin access only.
    """

    return entitlement_service.get_entitlement(db, entitlement_id)


# =========================================================
# 8. ADMIN API 4: UPDATE ENTITLEMENT
#    PATCH /api/entitlements/admin/{entitlement_id}
# =========================================================

@router.patch(
    "/admin/{entitlement_id}",
    response_model=EntitlementResponse,
)
def update_entitlement(
    entitlement_id: UUID,
    payload: EntitlementUpdate,
    _current_admin=Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Update entitlement status or expiry date.
    """

    return entitlement_service.update_entitlement(db, entitlement_id, payload)