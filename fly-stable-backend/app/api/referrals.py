from datetime import datetime
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user, get_current_student_user, get_db, get_optional_user
from app.core.config import settings
from app.models.referral import ReferralReward, StudentReferral
from app.models.user import User
from app.services import referral_service


router = APIRouter(prefix="/api/referrals", tags=["Refer and Earn"])
admin = APIRouter(prefix="/api/admin/referrals", tags=["Admin Referrals"], dependencies=[Depends(get_current_admin_user)])


class ValidateRequest(BaseModel):
    referral_code: str = Field(min_length=1, max_length=20)


class RejectRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class ReferralCodeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    referral_code: str
    referral_link: str


class RewardResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    referral_id: UUID
    amount: Decimal
    currency: str
    reward_status: str
    credited_at: datetime | None = None
    created_at: datetime
    transaction_type: str = "pending_credit"


@router.get("/code", response_model=ReferralCodeResponse)
def referral_code(current: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    code = referral_service.get_or_create_code(db, current.id)
    db.commit()
    base = settings.REFERRAL_FRONTEND_BASE_URL.rstrip("/")
    return {"referral_code": code.referral_code, "referral_link": f"{base}/signup?ref={code.referral_code}"}


@router.post("/validate")
def validate(
    payload: ValidateRequest, db: Session = Depends(get_db), current: User | None = Depends(get_optional_user),
):
    return referral_service.validate_code(db, payload.referral_code, current.id if current else None)


@router.get("/overview")
def overview(current: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    return referral_service.overview(db, current.id)


@router.get("/history")
def history(current: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    rows = referral_service.history(db, current.id)
    return [
        {
            "id": str(row.id), "referrer_user_id": str(row.referrer_user_id),
            "referred_user_id": str(row.referred_user_id), "referral_status": row.referral_status,
            "rejection_reason": row.rejection_reason, "registered_at": row.registered_at,
            "eligible_at": row.eligible_at, "approved_at": row.approved_at,
        }
        for row in rows
    ]


@router.get("/rewards", response_model=list[RewardResponse])
def rewards(current: User = Depends(get_current_student_user), db: Session = Depends(get_db)):
    rows = referral_service.rewards(db, current.id)
    return [
        {
            "id": row.id, "referral_id": row.referral_id, "amount": row.amount,
            "currency": row.currency, "reward_status": row.reward_status,
            "transaction_type": "pending_credit" if row.reward_status == "pending_credit" else row.reward_status,
            "credited_at": row.credited_at, "created_at": row.created_at,
        }
        for row in rows
    ]


@admin.get("")
def admin_list(status: str | None = Query(default=None), db: Session = Depends(get_db)):
    # Each referral's reward status comes from the same query (one reward per referral at most).
    statement = select(StudentReferral, ReferralReward.reward_status).outerjoin(
        ReferralReward, ReferralReward.referral_id == StudentReferral.id
    )
    if status:
        statement = statement.where(StudentReferral.referral_status == status)
    return [
        {
            "id": str(row.id), "referrer_user_id": str(row.referrer_user_id),
            "referred_user_id": str(row.referred_user_id), "referral_status": row.referral_status,
            "reward_status": reward_status or ("approved" if row.referral_status == "approved" else "not_created"),
            "rejection_reason": row.rejection_reason, "registered_at": row.registered_at,
        }
        for row, reward_status in db.execute(statement.order_by(StudentReferral.registered_at.desc())).all()
    ]


def _admin_referral(referral_id: UUID, db: Session, *, lock: bool = False) -> StudentReferral:
    referral = db.get(StudentReferral, referral_id, with_for_update=lock)
    if referral is None:
        raise HTTPException(404, "Referral not found.")
    return referral


def _admin_detail(referral: StudentReferral, db: Session) -> dict:
    reward_status = db.scalar(select(ReferralReward.reward_status).where(ReferralReward.referral_id == referral.id))
    return {
        "id": str(referral.id), "referrer_user_id": str(referral.referrer_user_id),
        "referred_user_id": str(referral.referred_user_id), "referral_status": referral.referral_status,
        "reward_status": reward_status or ("approved" if referral.referral_status == "approved" else "not_created"),
        "rejection_reason": referral.rejection_reason, "registered_at": referral.registered_at,
        "eligible_at": referral.eligible_at, "approved_at": referral.approved_at,
    }


@admin.get("/{referral_id}")
def admin_get(referral_id: UUID, db: Session = Depends(get_db)):
    return _admin_detail(_admin_referral(referral_id, db), db)


@admin.post("/{referral_id}/approve")
def admin_approve(
    referral_id: UUID,
    admin_user=Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    referral = _admin_referral(referral_id, db, lock=True)
    referrer = db.get(User, referral.referrer_user_id)
    if referrer is not None and admin_user.email == referrer.email:
        raise HTTPException(403, "An administrator cannot approve their own referral.")
    referral_service.approve(db, referral)
    db.commit()
    return _admin_detail(referral, db)


@admin.post("/{referral_id}/reject")
def admin_reject(referral_id: UUID, payload: RejectRequest, db: Session = Depends(get_db)):
    referral = _admin_referral(referral_id, db, lock=True)
    referral_service.reject(db, referral, payload.reason)
    db.commit()
    return _admin_detail(referral, db)

