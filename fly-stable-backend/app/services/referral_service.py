import secrets
import string
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.payment import Payment
from app.models.referral import ReferralReward, ReferralTransaction, StudentReferral, StudentReferralCode
from app.models.subscription_plan import SubscriptionPlan
from app.models.user import User
from app.services.notification_service import StudentEvent, publish_student_event


def _code() -> str:
    return "".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(8))


def get_or_create_code(db: Session, student_id: UUID) -> StudentReferralCode:
    existing_code = select(StudentReferralCode).where(StudentReferralCode.student_id == student_id)
    for _ in range(20):
        code = db.scalar(existing_code)
        if code is not None:
            return code
        code = db.scalar(
            insert(StudentReferralCode)
            .values(student_id=student_id, referral_code=_code(), created_at=datetime.now(UTC))
            .on_conflict_do_nothing()
            .returning(StudentReferralCode)
        )
        if code is not None:
            return code
    raise HTTPException(500, "Could not generate a referral code.")


def validate_code(db: Session, referral_code: str, student_id: UUID | None = None) -> dict:
    code = db.scalar(
        select(StudentReferralCode).where(StudentReferralCode.referral_code == referral_code.strip().upper())
    )
    return {"valid": code is not None and code.student_id != student_id}


def attribute_registration(db: Session, referred: User, referral_code: str) -> StudentReferral:
    code = db.scalar(
        select(StudentReferralCode).where(StudentReferralCode.referral_code == referral_code.strip().upper())
    )
    if code is None:
        raise HTTPException(404, "Referral code not found.")
    if code.student_id == referred.id:
        raise HTTPException(400, "You cannot use your own referral code.")
    existing = db.scalar(select(StudentReferral).where(StudentReferral.referred_user_id == referred.id))
    if existing is not None:
        if existing.referrer_user_id != code.student_id:
            raise HTTPException(409, "This student is already attributed to another referral.")
        return existing
    referral = StudentReferral(
        referrer_user_id=code.student_id,
        referred_user_id=referred.id,
        referral_status="registered",
        registered_at=datetime.now(UTC),
    )
    db.add(referral)
    db.flush()
    publish_student_event(
        db, code.student_id, StudentEvent.REFERRAL_REGISTERED, "New referral registration",
        "A referred student has created an account.", "student_referral", referral.id,
        metadata={"referred_user_id": str(referred.id)},
    )
    return referral


def overview(db: Session, student_id) -> dict:
    referrals = list(db.scalars(select(StudentReferral).where(StudentReferral.referrer_user_id == student_id)))
    rewards = list(db.scalars(select(ReferralReward).where(ReferralReward.referrer_user_id == student_id)))
    totals: dict[str, str] = {}
    for reward in rewards:
        if reward.reward_status == "credited":
            totals[reward.currency] = str(Decimal(totals.get(reward.currency, "0")) + reward.amount)
    return {
        "total_referrals": len(referrals),
        "pending_referrals": sum(r.referral_status in ("registered", "verified") for r in referrals),
        "successful_referrals": sum(r.referral_status in ("eligible", "approved") for r in referrals),
        "total_rewards_earned": totals,
    }


def history(db: Session, student_id) -> list[StudentReferral]:
    return list(db.scalars(
        select(StudentReferral).where(StudentReferral.referrer_user_id == student_id)
        .order_by(StudentReferral.registered_at.desc())
    ))


def rewards(db: Session, student_id) -> list[ReferralReward]:
    return list(db.scalars(
        select(ReferralReward).where(ReferralReward.referrer_user_id == student_id)
        .order_by(ReferralReward.created_at.desc())
    ))


def record_subscription_payment(db: Session, order: Order, payment: Payment) -> None:
    plans = db.execute(
        select(SubscriptionPlan.code, OrderItem.total_amount)
        .join(OrderItem, OrderItem.item_id == SubscriptionPlan.id)
        .where(OrderItem.order_id == order.id, OrderItem.item_type == "subscription_plan")
    ).all()
    if not plans:
        return
    referral = db.scalar(
        select(StudentReferral).where(StudentReferral.referred_user_id == order.user_id).with_for_update()
    )
    if referral is None or referral.referral_status not in ("registered", "verified"):
        return

    if payment.status == "paid":
        publish_student_event(
            db, referral.referrer_user_id, StudentEvent.REFERRAL_VERIFIED,
            "Referral verified", "The referred student's payment was recorded.",
            "student_referral", referral.id, metadata={"referral_status": "verified"},
        )
        if any(
            not code.upper().startswith("TRIAL") and amount >= settings.REFERRAL_MIN_SUBSCRIPTION_VALUE
            for code, amount in plans
        ):
            referral.referral_status = "eligible"
            referral.eligible_at = datetime.now(UTC)
            referral.qualifying_order_id = order.id
            publish_student_event(
                db, referral.referrer_user_id, StudentEvent.REFERRAL_ELIGIBLE,
                "Referral eligible", "Your referred student has met the eligibility requirements.",
                "student_referral", referral.id, metadata={"referral_status": "eligible"},
            )
        else:
            referral.referral_status = "verified"
    elif payment.status == "failed" and referral.referral_status == "registered":
        referral.referral_status = "verified"


def approve(db: Session, referral: StudentReferral) -> ReferralReward:
    if referral.referral_status == "approved":
        existing = db.scalar(select(ReferralReward).where(ReferralReward.referral_id == referral.id))
        if existing is not None:
            return existing
    if referral.referral_status == "rejected":
        raise HTTPException(409, "A rejected referral cannot be approved.")
    if referral.referral_status != "eligible":
        raise HTTPException(409, "Referral is not eligible for approval.")
    now = datetime.now(UTC)
    reward = ReferralReward(
        referral_id=referral.id, referrer_user_id=referral.referrer_user_id,
        amount=settings.REFERRAL_REWARD_AMOUNT, currency=settings.REFERRAL_REWARD_CURRENCY,
        reward_status="pending_credit", created_at=now, updated_at=now,
    )
    db.add(reward)
    db.flush()
    transaction = ReferralTransaction(
        referral_id=referral.id, reward_id=reward.id, transaction_type="pending_credit",
        amount=reward.amount, currency=reward.currency, created_at=now,
    )
    db.add(transaction)
    referral.referral_status = "approved"
    referral.approved_at = now
    publish_student_event(
        db, referral.referrer_user_id, StudentEvent.REFERRAL_APPROVED,
        "Referral approved", "Your referral reward has been approved.",
        "student_referral", referral.id,
        metadata={"referral_status": "approved", "reward_status": "pending_credit"},
    )
    return reward


def reject(db: Session, referral: StudentReferral, reason: str | None) -> StudentReferral:
    if referral.referral_status == "approved":
        raise HTTPException(409, "An approved referral cannot be rejected.")
    if referral.referral_status == "voided":
        raise HTTPException(409, "A voided referral cannot be rejected.")
    referral.referral_status = "rejected"
    referral.rejection_reason = reason
    publish_student_event(
        db, referral.referrer_user_id, StudentEvent.REFERRAL_REJECTED,
        "Referral rejected", "Your referral was rejected.",
        "student_referral", referral.id,
        metadata={"referral_status": "rejected", "rejection_reason": reason},
    )
    return referral


def record_subscription_refund(db: Session, payment: Payment) -> None:
    if payment.order_id is None or payment.status != "refunded":
        return
    referral = db.scalar(
        select(StudentReferral).where(StudentReferral.qualifying_order_id == payment.order_id).with_for_update()
    )
    if referral is None or referral.referral_status not in ("eligible", "approved"):
        return
    reward = db.scalar(select(ReferralReward).where(ReferralReward.referral_id == referral.id))
    now = datetime.now(UTC)
    referral.referral_status = "voided"
    if reward is not None:
        reward.reward_status = "voided"
        reward.voided_at = now
        reward.updated_at = now
        db.add(ReferralTransaction(
            referral_id=referral.id, reward_id=reward.id, transaction_type="voided",
            amount=reward.amount, currency=reward.currency, created_at=now,
        ))
