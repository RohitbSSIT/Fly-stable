"""Create, deliver and verify one-time passwords stored in otp_verifications."""

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.core.timezone import IST
from app.core.config import settings
from app.core.email import send_admin_setup_otp, send_admin_signup_otp, send_email_otp, send_password_reset_otp
from app.core.sms import send_phone_otp
from app.models.otp_verification import OTPVerification
from app.models.admin_user import AdminUser
from app.models.user import User


logger = logging.getLogger("flystable.otp")

CHANNELS = {"email", "phone"}
PURPOSES = {"registration", "login", "reset", "admin_setup", "admin_signup"}
EXPIRED_RECORD_RETENTION = timedelta(days=30)


class OTPServiceError(Exception):
    """Base exception for OTP service errors."""


class OTPNotFoundError(OTPServiceError):
    """No pending OTP was found."""


class OTPExpiredError(OTPServiceError):
    """The OTP has expired."""


class OTPInvalidError(OTPServiceError):
    """The supplied OTP is incorrect."""


class OTPAttemptsExceededError(OTPServiceError):
    """Maximum verification attempts exceeded."""


class OTPResendLimitError(OTPServiceError):
    """OTP resend cooldown or hourly request limit was reached."""


def generate_otp() -> str:
    """Return a cryptographically secure six-digit code."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(code: str) -> str:
    return hmac.new(
        settings.OTP_HASH_SECRET.encode("utf-8"), code.encode("ascii"), hashlib.sha256
    ).hexdigest()


def verify_otp_hash(code: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_otp(code), stored_hash)


def _deliver(channel: str, purpose: str, destination: str, code: str) -> None:
    """Send an OTP by SMS/email, or print it in the backend console in development."""
    if settings.OTP_DELIVERY_MODE == "console":
        # Console mode is only accepted when APP_ENV=development (enforced in config).
        print("\n" + "=" * 50)
        print(f"FLY STABLE - DEVELOPMENT {channel.upper()} OTP ({purpose})")
        print(f"{channel.capitalize()}: {destination}")
        print(f"OTP: {code}")
        print(f"Expires in: {settings.OTP_EXPIRE_MINUTES} minutes")
        print("=" * 50 + "\n")
    elif channel == "phone":
        send_phone_otp(destination, code)
    elif purpose == "admin_setup":
        send_admin_setup_otp(destination, code)
    elif purpose == "admin_signup":
        send_admin_signup_otp(destination, code)
    elif purpose == "reset":
        send_password_reset_otp(destination, code)
    else:
        send_email_otp(destination, code)


def _as_ist(value: datetime) -> datetime:
    # Naive values (only from databases without time zone support) are treated as IST.
    return value.replace(tzinfo=IST) if value.tzinfo is None else value.astimezone(IST)


def _destination_filter(channel: str, destination: str):
    column = OTPVerification.email if channel == "email" else OTPVerification.phone
    return column == destination


def _validate(channel: str, purpose: str) -> None:
    if channel not in CHANNELS:
        raise ValueError("Channel must be email or phone.")
    if purpose not in PURPOSES:
        raise ValueError("Invalid OTP purpose.")


def _owner(admin: bool):
    """(OTP owner column, account model): administrator codes belong to admin_users."""
    return (OTPVerification.admin_user_id, AdminUser) if admin else (OTPVerification.user_id, User)


def create_otp(
    db: Session,
    user_id: UUID,
    channel: str,
    destination: str,
    purpose: str,
    *,
    admin: bool = False,
) -> tuple[OTPVerification, str]:
    """Generate, store (hashed) and deliver a new OTP, enforcing resend limits.

    If delivery fails, the new code is expired immediately so the user can
    request another one without waiting for the cooldown.
    """
    _validate(channel, purpose)
    destination = destination.strip()
    if not destination:
        raise ValueError("A destination is required.")

    now = datetime.now(IST)
    owner_column, account_model = _owner(admin)
    same_destination = (
        owner_column == user_id,
        OTPVerification.purpose == purpose,
        _destination_filter(channel, destination),
    )

    db.execute(
        delete(OTPVerification).where(
            OTPVerification.expires_at < now - EXPIRED_RECORD_RETENTION
        )
    )
    # Lock the account row so concurrent requests for one account are serialized.
    db.scalar(select(account_model.id).where(account_model.id == user_id).with_for_update())

    latest_pending = db.scalar(
        select(OTPVerification)
        .where(
            *same_destination,
            OTPVerification.verified_at.is_(None),
            OTPVerification.expires_at > now,
        )
        .order_by(OTPVerification.created_at.desc())
        .limit(1)
    )
    cooldown = timedelta(seconds=settings.OTP_RESEND_COOLDOWN_SECONDS)
    if latest_pending and _as_ist(latest_pending.created_at) > now - cooldown:
        db.rollback()
        raise OTPResendLimitError("Please wait before requesting another OTP.")

    sent_last_hour = db.scalar(
        select(func.count())
        .select_from(OTPVerification)
        .where(*same_destination, OTPVerification.created_at >= now - timedelta(hours=1))
    )
    if sent_last_hour >= settings.OTP_MAX_REQUESTS_PER_HOUR:
        db.rollback()
        raise OTPResendLimitError("OTP request limit reached. Try again later.")

    # Only the newest code for a destination and purpose stays valid.
    db.execute(
        update(OTPVerification)
        .where(*same_destination, OTPVerification.verified_at.is_(None))
        .values(expires_at=now)
    )

    code = generate_otp()
    record = OTPVerification(
        **{"admin_user_id" if admin else "user_id": user_id},
        phone=destination if channel == "phone" else "",
        email=destination if channel == "email" else None,
        otp_hash=hash_otp(code),
        purpose=purpose,
        expires_at=now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
        attempts=0,
    )
    db.add(record)
    db.commit()

    try:
        _deliver(channel, purpose, destination, code)
    except Exception:
        logger.exception("OTP delivery failed (channel=%s, purpose=%s).", channel, purpose)
        record.expires_at = datetime.now(IST)
        db.commit()
        raise

    return record, code


def verify_otp(
    db: Session,
    user_id: UUID,
    channel: str,
    destination: str,
    code: str,
    purpose: str,
    *,
    commit: bool = True,
    admin: bool = False,
) -> OTPVerification:
    """Check a code against the latest pending OTP and mark it used.

    Wrong codes count as attempts; the record is locked to prevent races.
    """
    _validate(channel, purpose)
    if not (code.isdigit() and len(code) == 6):
        raise OTPInvalidError("Enter a valid six-digit OTP.")

    record = db.scalar(
        select(OTPVerification)
        .where(
            _owner(admin)[0] == user_id,
            _destination_filter(channel, destination.strip()),
            OTPVerification.purpose == purpose,
            OTPVerification.verified_at.is_(None),
        )
        .order_by(OTPVerification.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if record is None:
        raise OTPNotFoundError("No pending OTP found. Request a new OTP.")
    if record.attempts >= settings.OTP_MAX_ATTEMPTS:
        raise OTPAttemptsExceededError("Too many attempts. Request a new OTP.")
    if _as_ist(record.expires_at) <= datetime.now(IST):
        raise OTPExpiredError("OTP expired. Request a new OTP.")

    record.attempts += 1
    if not verify_otp_hash(code, record.otp_hash):
        db.commit()
        if record.attempts >= settings.OTP_MAX_ATTEMPTS:
            raise OTPAttemptsExceededError("Too many attempts. Request a new OTP.")
        raise OTPInvalidError("Incorrect OTP.")

    record.verified_at = datetime.now(IST)
    if commit:
        db.commit()
    return record
