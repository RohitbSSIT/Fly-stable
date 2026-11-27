from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Header, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import (
    Pagination,
    get_current_active_user,
    get_current_admin_user,
    get_current_student_user,
    get_db,
    pagination,
)
from app.models.user import User
from app.schemas.rental import (
    DownloadLinkResponse,
    KYCDocumentResponse,
    KYCDocumentType,
    RentalOrderCreate,
    RentalOrderResponse,
    RentalQuoteRequest,
    RentalQuoteResponse,
    RentalProductCreate,
    RentalProductResponse,
    RentalProductUpdate,
    RentalStatus,
    RentalStatusChange,
    RentalStatusHistoryResponse,
)
from app.services import kyc_service, rental_service
from app.services.rate_limit import FILE_UPLOAD, per_user


router = APIRouter(
    prefix="/api/rentals",
    tags=["Rentals"],
)


@router.post(
    "/products",
    response_model=RentalProductResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_rental_product(
    payload: RentalProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return rental_service.create_rental_product(db, payload, current_user)


@router.patch(
    "/products/{product_id}",
    response_model=RentalProductResponse,
)
def update_rental_product(
    product_id: UUID,
    payload: RentalProductUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return rental_service.update_rental_product(
        db,
        product_id,
        payload,
        current_user,
    )


@router.get(
    "/products",
    response_model=list[RentalProductResponse],
)
def list_rental_products(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return rental_service.list_rental_products(db)


@router.get(
    "/products/{product_id}",
    response_model=RentalProductResponse,
)
def get_rental_product(
    product_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return rental_service.get_rental_product(db, product_id)


@router.post("/quote", response_model=RentalQuoteResponse)
def quote_rental(
    payload: RentalQuoteRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_student_user),
):
    return rental_service.quote_rental(db, payload)


@router.post(
    "/orders",
    response_model=RentalOrderResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_rental_order(
    payload: RentalOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
    idempotency_key: UUID | None = Header(default=None),
):
    return rental_service.create_rental_order(db, payload, current_user, idempotency_key)


@router.get("/my-orders", response_model=list[RentalOrderResponse])
@router.get(
    "/orders/mine",
    response_model=list[RentalOrderResponse],
)
def list_my_rental_orders(
    status_filter: RentalStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return rental_service.list_rental_orders(db, status_filter, current_user.id, None, 0)


@router.get("/orders/{order_id}", response_model=RentalOrderResponse)
def get_rental_order(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return rental_service.get_rental_order(db, order_id, current_user)


@router.get("/{order_id:uuid}", response_model=RentalOrderResponse)
def get_my_rental_order(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return rental_service.get_rental_order(db, order_id, current_user)


@router.get("/orders/{order_id}/history", response_model=list[RentalStatusHistoryResponse])
def get_rental_order_history(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return rental_service.list_status_history(db, order_id, current_user)


# KYC documents (stored in a private S3 bucket)
@router.post(
    "/kyc-documents",
    response_model=KYCDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(per_user(FILE_UPLOAD, get_current_student_user))],
)
def upload_kyc_document(
    document_type: KYCDocumentType = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return kyc_service.upload_document(db, current_user, document_type, file)


@router.get("/kyc-documents/mine", response_model=list[KYCDocumentResponse])
def list_my_kyc_documents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_student_user),
):
    return kyc_service.list_documents(db, current_user.id)


@router.get("/kyc-documents/{document_id}/download", response_model=DownloadLinkResponse)
def download_kyc_document(
    document_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return kyc_service.download_link(db, current_user, document_id)


rentals_router = router

router = APIRouter(prefix="/api/admin/rentals", tags=["Admin - Rentals"])


@router.get("/orders", response_model=list[RentalOrderResponse])
def admin_list_rental_orders(
    status_filter: RentalStatus | None = Query(default=None, alias="status"),
    student_id: UUID | None = None,
    page: Pagination = Depends(pagination),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return rental_service.list_rental_orders(db, status_filter, student_id, page.limit, page.offset)


@router.get("/orders/{order_id}", response_model=RentalOrderResponse)
def admin_get_rental_order(
    order_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return rental_service.get_rental_order(db, order_id, current_user)


@router.post("/orders/{order_id}/status", response_model=RentalOrderResponse)
def admin_change_rental_status(
    order_id: UUID,
    payload: RentalStatusChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user),
):
    return rental_service.change_rental_status(db, order_id, payload.status, current_user, payload.note)


@router.get("/kyc-documents", response_model=list[KYCDocumentResponse])
def admin_list_kyc_documents(
    user_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin_user),
):
    return kyc_service.list_documents(db, user_id)


admin_rentals_router = router
router = rentals_router
