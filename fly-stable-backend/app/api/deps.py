from uuid import UUID

from dataclasses import dataclass

from fastapi import Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.jwt import InvalidTokenError, decode_access_token
from app.models.admin_access import Admin, SuperAdmin
from app.models.admin_user import AdminUser
from app.models.user import User
from app.services.auth_service import active_admin_account


__all__ = [
    "get_db",
    "get_current_user",
    "get_optional_user",
    "get_current_active_user",
    "get_current_admin_user",
    "get_current_student_user",
    "Pagination",
    "pagination",
]

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)
admin_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/admin/login", scheme_name="AdminPasswordBearer")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    return _user_from_token(token, db)


def get_optional_user(
    token: str | None = Depends(optional_oauth2_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """The signed-in user for public endpoints that unlock more for members; None if anonymous."""
    return _user_from_token(token, db) if token else None


def _user_from_token(token: str, db: Session, *, require_admin: bool = False) -> User | AdminUser:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        claims = decode_access_token(token)
        user_id = UUID(claims["sub"])
    except (InvalidTokenError, ValueError):
        raise credentials_error

    scope = claims.get("session_scope", "student")
    if scope not in ("student", "admin"):
        raise credentials_error
    if require_admin and scope != "admin":
        raise HTTPException(status_code=403, detail="Administrator access is required.")

    # Administrator and student accounts live in separate tables; the token's scope says which.
    user = db.get(AdminUser if scope == "admin" else User, user_id)
    if user is None:
        raise credentials_error
    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive.",
        )
    if scope == "admin":
        if active_admin_account(db, user) is None:
            raise HTTPException(status_code=403, detail="Administrator access is required.")
    elif user.role != "student":
        raise credentials_error
    return user


def get_current_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    return current_user


def get_current_admin_user(
    token: str = Depends(admin_oauth2_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    return _user_from_token(token, db, require_admin=True)


def get_current_admin_account(
    user: AdminUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> Admin | SuperAdmin:
    account = active_admin_account(db, user)
    if account is None:
        raise HTTPException(status_code=403, detail="Administrator access is required.")
    return account


def get_current_super_admin(
    account: Admin | SuperAdmin = Depends(get_current_admin_account),
) -> SuperAdmin:
    if not isinstance(account, SuperAdmin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin access is required.",
        )
    return account


def get_current_student_user(
    current_user: User = Depends(get_current_active_user),
) -> User:
    if current_user.role != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student access is required.",
        )
    return current_user


@dataclass(frozen=True)
class Pagination:
    limit: int
    offset: int


def pagination(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> Pagination:
    """Shared ?limit=&offset= query parameters for list endpoints."""
    return Pagination(limit=limit, offset=offset)
