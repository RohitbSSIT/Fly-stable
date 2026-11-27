"""Database-backed rate limits, shared by every API instance (no in-memory state).

Each limit is a fixed window: a counter per (limit name, key) that resets when the window ends.
Keys are hashed, so identifiers and IP addresses are never stored in clear.
"""

import hashlib
import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from ipaddress import ip_address

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.timezone import IST
from app.models.rate_limit import RateLimit
from app.models.user import User


@dataclass(frozen=True)
class Limit:
    name: str
    max_hits: int
    window: timedelta


# Per IP limits are generous: a whole classroom can share one IP address.
LOGIN_FAILURES = Limit("login", 5, timedelta(minutes=15))  # per identifier + IP
LOGIN_FAILURES_PER_IP = Limit("login-ip", 50, timedelta(minutes=15))
ADMIN_LOGIN_FAILURES = Limit("admin-login", 5, timedelta(minutes=15))
ADMIN_LOGIN_FAILURES_PER_IP = Limit("admin-login-ip", 50, timedelta(minutes=15))
SIGNUP = Limit("signup", 20, timedelta(hours=1))
OTP_REQUEST = Limit("otp-request", 60, timedelta(hours=1))  # also forgot-password
OTP_VERIFY = Limit("otp-verify", 100, timedelta(minutes=15))  # also reset-password
TOKEN_REFRESH = Limit("refresh", 300, timedelta(minutes=15))
OAUTH_SIGN_IN = Limit("oauth", 60, timedelta(minutes=15))
PRACTICE_ANSWER = Limit("practice-answer", 120, timedelta(minutes=1))  # per user
FILE_UPLOAD = Limit("upload", 10, timedelta(hours=1))  # per user

TOO_MANY_REQUESTS = "Too many requests. Please wait a moment and try again."


def client_ip(request: Request | None) -> str:
    # Behind a proxy, run uvicorn with --proxy-headers so request.client is the real client.
    host = request.client.host if request and request.client else "unknown"
    try:
        return str(ip_address(host))
    except ValueError:
        return "unknown"


def _key_hash(limit: Limit, key: str) -> str:
    return hashlib.sha256(f"{limit.name}|{key.strip().lower()}".encode()).hexdigest()


def _too_many(limit: Limit, window_started_at: datetime, message: str) -> HTTPException:
    if window_started_at.tzinfo is None:
        window_started_at = window_started_at.replace(tzinfo=IST)
    retry_after = max(1, math.ceil((window_started_at + limit.window - datetime.now(IST)).total_seconds()))
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=message,
        headers={"Retry-After": str(retry_after)},
    )


def hit(db: Session, limit: Limit, key: str) -> tuple[int, datetime]:
    """Count one event atomically and commit; returns (hits in the window, window start)."""
    now = datetime.now(IST)
    expired = RateLimit.window_started_at <= now - limit.window
    statement = insert(RateLimit).values(key_hash=_key_hash(limit, key), hits=1, window_started_at=now)
    statement = statement.on_conflict_do_update(
        index_elements=[RateLimit.key_hash],
        set_={
            "hits": case((expired, 1), else_=RateLimit.hits + 1),
            "window_started_at": case((expired, now), else_=RateLimit.window_started_at),
        },
    ).returning(RateLimit.hits, RateLimit.window_started_at)
    hits, started = db.execute(statement).one()
    # Opportunistic clean-up keeps the table small without a scheduled job.
    db.execute(delete(RateLimit).where(RateLimit.window_started_at < now - timedelta(days=1)))
    db.commit()
    return hits, started


def enforce(db: Session, limit: Limit, key: str, message: str = TOO_MANY_REQUESTS) -> None:
    """Count this request and refuse it with 429 once the window's budget is spent."""
    hits, started = hit(db, limit, key)
    if hits > limit.max_hits:
        raise _too_many(limit, started, message)


def ensure_not_exhausted(db: Session, limit: Limit, key: str, message: str = TOO_MANY_REQUESTS) -> None:
    """Refuse with 429 if the budget is already spent, without counting this request."""
    record = db.scalar(select(RateLimit).where(RateLimit.key_hash == _key_hash(limit, key)))
    if record is None:
        return
    started = record.window_started_at if record.window_started_at.tzinfo else record.window_started_at.replace(tzinfo=IST)
    if record.hits >= limit.max_hits and started > datetime.now(IST) - limit.window:
        raise _too_many(limit, started, message)


def clear(db: Session, limit: Limit, key: str) -> None:
    db.execute(delete(RateLimit).where(RateLimit.key_hash == _key_hash(limit, key)))


def per_ip(limit: Limit):
    """Route dependency: limit by client IP address."""

    def dependency(request: Request, db: Session = Depends(get_db)) -> None:
        enforce(db, limit, client_ip(request))

    return dependency


def per_user(limit: Limit, user_dependency):
    """Route dependency: limit by the signed-in user (after the route's own auth check)."""

    def dependency(user: User = Depends(user_dependency), db: Session = Depends(get_db)) -> None:
        enforce(db, limit, str(user.id))

    return dependency
