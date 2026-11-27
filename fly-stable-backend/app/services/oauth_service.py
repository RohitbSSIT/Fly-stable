"""Sign in with Google or Apple.

The browser gets an OpenID Connect ID token from the provider and posts it here. The token is
verified against the provider's published signing keys (JWKS), audience (our client ID), issuer
and expiry. A verified identity then maps to a Fly Stable account:

1. an identity linked earlier signs that user in;
2. otherwise a verified email that matches an existing account links the identity to it;
3. otherwise a new student account is needed: it still requires a verified phone number, so the
   caller gets a short-lived signup token to complete with a phone number and a phone OTP.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import lru_cache
from typing import Literal

import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.timezone import IST
from app.models.oauth_identity import OAuthIdentity
from app.models.user import User
from app.services import notification_events

ProviderName = Literal["google", "apple"]

SIGNUP_TOKEN_TYPE = "oauth_signup"
SIGNUP_TOKEN_MINUTES = 15
CLOCK_SKEW_SECONDS = 60


@dataclass(frozen=True)
class Provider:
    label: str
    jwks_url: str
    issuers: tuple[str, ...]

    def client_id(self, name: ProviderName) -> str | None:
        return settings.GOOGLE_CLIENT_ID if name == "google" else settings.APPLE_CLIENT_ID


PROVIDERS: dict[ProviderName, Provider] = {
    "google": Provider(
        "Google",
        "https://www.googleapis.com/oauth2/v3/certs",
        ("https://accounts.google.com", "accounts.google.com"),
    ),
    "apple": Provider("Apple", "https://appleid.apple.com/auth/keys", ("https://appleid.apple.com",)),
}


class OAuthError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


@dataclass(frozen=True)
class ProviderIdentity:
    provider: ProviderName
    subject: str
    email: str | None
    email_verified: bool
    name: str | None


@lru_cache
def _jwk_client(jwks_url: str) -> jwt.PyJWKClient:
    # Keys are cached for an hour; an unknown key id triggers one refetch (key rotation).
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=3600, timeout=10)


def _signing_key(provider: Provider, id_token: str):
    return _jwk_client(provider.jwks_url).get_signing_key_from_jwt(id_token).key


def verify_id_token(name: ProviderName, id_token: str, nonce: str | None) -> ProviderIdentity:
    provider = PROVIDERS[name]
    client_id = provider.client_id(name)
    if not client_id:
        raise OAuthError(503, f"{provider.label} sign-in is not configured.")

    invalid = OAuthError(401, f"The {provider.label} sign-in could not be verified. Please try again.")
    try:
        key = _signing_key(provider, id_token)
    except jwt.PyJWKClientConnectionError as error:
        raise OAuthError(503, f"{provider.label} sign-in is temporarily unavailable.") from error
    except (jwt.PyJWKClientError, jwt.InvalidTokenError) as error:
        raise invalid from error
    try:
        claims = jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=provider.issuers,
            leeway=CLOCK_SKEW_SECONDS,
            options={"require": ["iss", "aud", "exp", "iat", "sub"]},
        )
    except jwt.InvalidTokenError as error:
        raise invalid from error

    # The nonce binds the token to the sign-in the browser started.
    if (claims.get("nonce") or nonce) and claims.get("nonce") != nonce:
        raise invalid

    email = claims.get("email")
    return ProviderIdentity(
        provider=name,
        subject=str(claims["sub"]),
        email=email.strip().lower() if isinstance(email, str) and email.strip() else None,
        # Google sends a boolean; Apple sends "true"/"false" strings.
        email_verified=claims.get("email_verified") in (True, "true"),
        name=claims.get("name") if isinstance(claims.get("name"), str) else None,
    )


def find_or_link_user(db: Session, identity: ProviderIdentity) -> User | None:
    """The account for this identity, linking it by verified email; None if a new account is needed."""
    linked = db.scalar(
        select(OAuthIdentity).where(
            OAuthIdentity.provider == identity.provider,
            OAuthIdentity.subject == identity.subject,
        )
    )
    if linked is not None:
        user = db.scalar(select(User).where(User.id == linked.user_id).with_for_update())
        if user is not None and user.role != "student":
            raise OAuthError(401, "Could not sign in.")
        return user

    label = PROVIDERS[identity.provider].label
    if not identity.email or not identity.email_verified:
        raise OAuthError(400, f"Your {label} account has no verified email address.")
    user = db.scalar(select(User).where(User.email == identity.email).with_for_update())
    if user is None:
        return None
    if user.role != "student":
        raise OAuthError(401, "Could not sign in.")
    if user.status != "active":
        raise OAuthError(403, "This account cannot sign in. Please contact support.")
    db.add(OAuthIdentity(user_id=user.id, provider=identity.provider, subject=identity.subject, email=identity.email))
    # The provider has just proven ownership of this email address.
    was_complete = user.email_verified and user.phone_verified
    user.email_verified = True
    if not was_complete and user.phone_verified:
        notification_events.application_verified(db, user)
    db.flush()
    return user


def create_signup_token(identity: ProviderIdentity) -> str:
    now = datetime.now(IST)
    return jwt.encode(
        {
            "type": SIGNUP_TOKEN_TYPE,
            "provider": identity.provider,
            "sub": identity.subject,
            "email": identity.email,
            "name": identity.name,
            "iat": now,
            "exp": now + timedelta(minutes=SIGNUP_TOKEN_MINUTES),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def read_signup_token(token: str) -> ProviderIdentity:
    try:
        claims = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "exp", "type", "provider", "email"]},
        )
    except jwt.InvalidTokenError as error:
        raise OAuthError(400, "The sign-up session has expired. Please sign in again.") from error
    if claims["type"] != SIGNUP_TOKEN_TYPE or claims["provider"] not in PROVIDERS:
        raise OAuthError(400, "The sign-up session has expired. Please sign in again.")
    return ProviderIdentity(
        provider=claims["provider"],
        subject=claims["sub"],
        email=claims["email"],
        email_verified=True,
        name=claims.get("name"),
    )
