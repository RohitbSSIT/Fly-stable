import hashlib
import secrets
from datetime import datetime, timedelta
from ipaddress import ip_address
from typing import Literal

from argon2.exceptions import InvalidHashError, VerificationError
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from starlette.requests import Request

from app.core.timezone import IST
from app.core.config import settings
from app.models.admin_access import Admin, AdminAccessRequest, SuperAdmin
from app.models.admin_user import AdminRefreshToken, AdminUser
from app.models.refresh_token import RefreshToken
from app.models.user import User

SessionScope = Literal["student", "admin"]
password_hash = PasswordHash.recommended()


class InvalidRefreshTokenError(Exception):
    pass


def password_matches(password: str, stored_hash: str) -> bool:
    try:
        return password_hash.verify(password, stored_hash)
    except (InvalidHashError, VerificationError, UnknownHashError, ValueError):
        return False


def admin_account_for_user(db: Session, user: AdminUser, *, lock: bool = False) -> Admin | SuperAdmin | None:
    if user.admin_role == "super_admin":
        statement = select(SuperAdmin).where(SuperAdmin.user_id == user.id)
    elif user.admin_role == "sub_admin":
        statement = select(Admin).where(Admin.user_id == user.id)
    else:
        return None
    return db.scalar(statement.with_for_update() if lock else statement)


def active_admin_account(db: Session, user: AdminUser) -> Admin | SuperAdmin | None:
    if not isinstance(user, AdminUser) or user.status != "active" or not user.email_verified:
        return None
    account = admin_account_for_user(db, user)
    if account is None or not account.is_active:
        return None
    if isinstance(account, Admin) and not db.scalar(
        select(AdminAccessRequest.id).where(
            AdminAccessRequest.admin_account_id == account.id,
            AdminAccessRequest.status == "Approved",
        )
    ):
        return None
    return account


def _as_ist(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=IST)
    return value.astimezone(IST)


def _refresh_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _request_metadata(request: Request | None) -> tuple[str | None, str | None]:
    if request is None:
        return None, None
    user_agent = request.headers.get("user-agent")
    device_info = user_agent[:1000] if user_agent else None
    raw_ip = request.client.host if request.client else None
    try:
        client_ip = str(ip_address(raw_ip)) if raw_ip else None
    except ValueError:
        client_ip = None
    return device_info, client_ip


def _session_tables(scope: SessionScope):
    """(token model, its owner column, owner model): admin sessions are stored apart from students'."""
    if scope == "admin":
        return AdminRefreshToken, AdminRefreshToken.admin_user_id, AdminUser
    return RefreshToken, RefreshToken.user_id, User


def issue_refresh_token(
    db: Session,
    user: User | AdminUser,
    request: Request | None,
    *,
    scope: SessionScope = "student",
) -> str:
    token = secrets.token_urlsafe(48)
    device_info, client_ip = _request_metadata(request)
    expires_at = datetime.now(IST) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    common = {
        "token_hash": _refresh_token_hash(token),
        "expires_at": expires_at,
        "device_info": device_info,
        "ip_address": client_ip,
    }
    if scope == "admin":
        db.add(AdminRefreshToken(admin_user_id=user.id, **common))
    else:
        db.add(RefreshToken(user_id=user.id, session_scope=scope, **common))
    return token


def rotate_refresh_token(
    db: Session,
    token: str,
    request: Request | None,
    *,
    scope: SessionScope = "student",
) -> tuple[User | AdminUser, str]:
    token_model, owner_column, owner_model = _session_tables(scope)
    token_hash = _refresh_token_hash(token)
    owner_id = db.scalar(select(owner_column).where(token_model.token_hash == token_hash))
    if owner_id is None:
        raise InvalidRefreshTokenError

    # Password changes and account activation also lock the account before touching refresh tokens.
    user = db.scalar(select(owner_model).where(owner_model.id == owner_id).with_for_update())
    stored_token = db.scalar(
        select(token_model).where(token_model.token_hash == token_hash).with_for_update()
    )
    if stored_token is None:
        raise InvalidRefreshTokenError

    now = datetime.now(IST)
    if stored_token.revoked_at is not None:
        db.execute(
            update(token_model)
            .where(owner_column == owner_id, token_model.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        db.commit()
        raise InvalidRefreshTokenError

    if _as_ist(stored_token.expires_at) <= now:
        stored_token.revoked_at = now
        db.commit()
        raise InvalidRefreshTokenError

    if (
        user is None
        or user.status != "active"
        or (scope == "student" and user.role != "student")
        or (scope == "admin" and active_admin_account(db, user) is None)
    ):
        stored_token.revoked_at = now
        db.commit()
        raise InvalidRefreshTokenError

    stored_token.revoked_at = now
    rotated_token = issue_refresh_token(db, user, request, scope=scope)
    db.commit()
    return user, rotated_token


def revoke_refresh_token(
    db: Session, user: User | AdminUser, token: str, *, scope: SessionScope = "student"
) -> None:
    token_model, owner_column, _ = _session_tables(scope)
    stored_token = db.scalar(
        select(token_model)
        .where(owner_column == user.id, token_model.token_hash == _refresh_token_hash(token))
        .with_for_update()
    )
    if stored_token is not None and stored_token.revoked_at is None:
        stored_token.revoked_at = datetime.now(IST)
        db.commit()


def revoke_all_refresh_tokens(
    db: Session, user: User | AdminUser, *, scope: SessionScope = "student", commit: bool = True
) -> None:
    token_model, owner_column, _ = _session_tables(scope)
    db.execute(
        update(token_model)
        .where(owner_column == user.id, token_model.revoked_at.is_(None))
        .values(revoked_at=datetime.now(IST))
    )
    if commit:
        db.commit()
