from datetime import datetime, timedelta
from typing import Any

import jwt

from app.core.timezone import IST
from app.core.config import settings


InvalidTokenError = jwt.InvalidTokenError

_RESERVED_CLAIMS = {"sub", "iat", "exp", "type"}


def create_access_token(
    subject: str,
    expires_delta: timedelta | None = None,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    now = datetime.now(IST)
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": now,
        "exp": now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)),
        "type": "access",
    }

    if extra_claims:
        if _RESERVED_CLAIMS.intersection(extra_claims):
            raise ValueError("Extra claims contain reserved JWT fields.")
        payload.update(extra_claims)

    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Return the claims of a valid access token, or raise InvalidTokenError."""
    payload = jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["sub", "exp", "type"]},
    )

    if payload["type"] != "access":
        raise InvalidTokenError("Invalid token type.")

    return payload
