"""Browser sessions keep the refresh token in an httpOnly cookie that page scripts cannot read.

Browser clients mark every request with the CSRF header below. A cross-site page cannot send a
custom header without a CORS preflight, which only CORS_ORIGINS pass, so a request carrying the
cookie and this header comes from the Fly Stable site. Clients that do not send the header
(API tools, future native apps) keep receiving the refresh token in the response body.
"""

from typing import TypeVar

from fastapi import HTTPException, Request, Response, status
from pydantic import BaseModel

from app.core.config import settings

REFRESH_COOKIE = "fs_refresh"
COOKIE_PATH = "/api/auth"  # only the refresh and logout endpoints ever see it
ADMIN_REFRESH_COOKIE = "fs_admin_refresh"
ADMIN_COOKIE_PATH = "/api/admin"
CSRF_HEADER = "X-Requested-With"
CSRF_VALUE = "fly-stable"

Tokens = TypeVar("Tokens", bound=BaseModel)


def is_browser_client(request: Request | None) -> bool:
    return request is not None and request.headers.get(CSRF_HEADER) == CSRF_VALUE


def set_refresh_cookie(response: Response, refresh_token: str, *, admin: bool = False) -> None:
    response.set_cookie(
        ADMIN_REFRESH_COOKIE if admin else REFRESH_COOKIE,
        refresh_token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=ADMIN_COOKIE_PATH if admin else COOKIE_PATH,
        secure=settings.APP_ENV == "production",
        httponly=True,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def clear_refresh_cookie(response: Response, *, admin: bool = False) -> None:
    response.delete_cookie(
        ADMIN_REFRESH_COOKIE if admin else REFRESH_COOKIE,
        path=ADMIN_COOKIE_PATH if admin else COOKIE_PATH,
        secure=settings.APP_ENV == "production",
        httponly=True,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def deliver_tokens(
    request: Request | None, response: Response, tokens: Tokens, *, admin: bool = False
) -> Tokens:
    """Move the refresh token into the cookie for browser clients; others get it in the body."""
    refresh_token = getattr(tokens, "refresh_token", None)
    if not refresh_token or not is_browser_client(request):
        return tokens
    set_refresh_cookie(response, refresh_token, admin=admin)
    return tokens.model_copy(update={"refresh_token": None})


def refresh_token_from(request: Request, body_token: str | None, *, admin: bool = False) -> str:
    """The token from the body, or from the cookie when the CSRF header is present."""
    if body_token:
        return body_token
    cookie_token = request.cookies.get(ADMIN_REFRESH_COOKIE if admin else REFRESH_COOKIE)
    if cookie_token and not is_browser_client(request):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing CSRF header.")
    if not cookie_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The refresh token is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return cookie_token
