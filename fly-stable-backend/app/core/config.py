import json
import logging
import os
import secrets
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


# Backend project root: fly-stable-backend/
BASE_DIR = Path(__file__).resolve().parents[2]

# Development only: JWT_SECRET_KEY / OTP_HASH_SECRET generated when .env leaves them out, kept here
# (gitignored) so sessions survive restarts and --reload.
DEV_SECRETS_FILE = BASE_DIR / ".local_storage" / "dev-secrets.json"
_GENERATED_SECRETS = ("JWT_SECRET_KEY", "OTP_HASH_SECRET")
_PLACEHOLDER_PREFIX = "replace-with"
_SECRET_HINT = 'generate one with: python -c "import secrets; print(secrets.token_urlsafe(48))"'

# libpq sslmode values in DATABASE_URL, mapped onto DB_SSLMODE.
_URL_SSLMODES = {
    "disable": "disable",
    "allow": "require",
    "prefer": "require",
    "require": "require",
    "verify-ca": "verify-full",
    "verify-full": "verify-full",
}


def _development_secrets() -> dict[str, str]:
    """Read the generated development secrets, creating any that are missing."""
    try:
        stored = json.loads(DEV_SECRETS_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        stored = {}
    missing = [name for name in _GENERATED_SECRETS if len(str(stored.get(name, ""))) < 32]
    if missing:
        for name in missing:
            stored[name] = secrets.token_urlsafe(48)
        DEV_SECRETS_FILE.parent.mkdir(parents=True, exist_ok=True)
        DEV_SECRETS_FILE.write_text(json.dumps(stored, indent=2), encoding="utf-8")
        try:
            os.chmod(DEV_SECRETS_FILE, 0o600)
        except OSError:
            pass
        logging.getLogger(__name__).warning(
            "Generated development %s in %s. Set them in .env to choose your own.",
            " and ".join(missing),
            DEV_SECRETS_FILE,
        )
    return stored


class Settings(BaseSettings):
    """All configuration, read once from the environment and the project-root `.env`.

    Shell environment variables take precedence over `.env`.
    Secret values use repr=False so they never appear in logs or tracebacks.
    """

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
        # `NAME=` with no value counts as not set, so the default applies.
        env_ignore_empty=True,
    )

    # Application
    APP_ENV: Literal["development", "production"] = "development"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
    # Comma-separated host names the API answers to, e.g. "api.flystable.com". "*" allows any.
    ALLOWED_HOSTS: str = "*"
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    # "json" lines for log collectors, "text" for terminals. Empty: json in production, text otherwise.
    LOG_FORMAT: Literal["", "text", "json"] = ""

    # PostgreSQL (AWS RDS, or any PostgreSQL such as Neon). Either the DB_* values or one
    # connection URL (DATABASE_URL, also read from DB_URL); the URL wins when both are set.
    DATABASE_URL: str | None = Field(
        default=None, repr=False, validation_alias=AliasChoices("DATABASE_URL", "DB_URL")
    )
    DB_HOST: str = ""
    DB_PORT: int = 5432
    DB_NAME: str = "postgres"
    DB_USER: str = ""
    DB_PASSWORD: str = Field(default="", repr=False)
    # AWS RDS requires TLS. "require" encrypts; "verify-full" also checks the certificate and host
    # name (system CA store, or DB_SSL_CA_CERT). "disable" only for a local PostgreSQL without SSL.
    DB_SSLMODE: Literal["disable", "require", "verify-full"] = "require"
    # Optional CA bundle (e.g. AWS RDS global-bundle.pem) to verify the server certificate.
    # A relative path is resolved from the project root.
    DB_SSL_CA_CERT: str | None = None

    # JWT authentication. Required in production; generated in development when left out.
    JWT_SECRET_KEY: str = Field(default="", repr=False)
    JWT_ALGORITHM: Literal["HS256", "HS384", "HS512"] = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, gt=0, le=1440)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7, gt=0, le=365)
    # Browser refresh-token cookie (httpOnly, Secure in production). "lax" works when the site and
    # the API share a registrable domain (flystable.com + api.flystable.com); use "none" only if
    # they are on unrelated domains.
    REFRESH_COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"

    # Sign in with Google / Apple: the OAuth client IDs the ID tokens must be issued to
    # (Google web client ID; Apple Services ID). Empty: that provider is turned off.
    GOOGLE_CLIENT_ID: str | None = None
    APPLE_CLIENT_ID: str | None = None

    # One-time passwords
    OTP_HASH_SECRET: str = Field(default="", repr=False)
    OTP_DELIVERY_MODE: Literal["console", "sms"] = "sms"
    OTP_EXPIRE_MINUTES: int = Field(default=5, ge=1, le=30)
    OTP_MAX_ATTEMPTS: int = Field(default=5, ge=1, le=10)
    OTP_RESEND_COOLDOWN_SECONDS: int = Field(default=60, ge=1, le=3600)
    OTP_MAX_REQUESTS_PER_HOUR: int = Field(default=5, ge=1, le=20)

    # Gmail SMTP (email OTPs)
    SMTP_HOST: str | None = None
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = Field(default=None, repr=False)
    SMTP_FROM: str | None = None

    # Twilio (phone OTPs when OTP_DELIVERY_MODE=sms)
    TWILIO_ACCOUNT_SID: str | None = None
    TWILIO_AUTH_TOKEN: str | None = Field(default=None, repr=False)
    TWILIO_FROM_NUMBER: str | None = None
    TWILIO_DEFAULT_COUNTRY_CODE: str = Field(default="+91", pattern=r"^\+[1-9][0-9]{0,3}$")

    # Razorpay payments
    RAZORPAY_KEY_ID: str | None = None
    RAZORPAY_KEY_SECRET: str | None = Field(default=None, repr=False)
    RAZORPAY_WEBHOOK_SECRET: str | None = Field(default=None, repr=False)
    PSYCHOMETRIC_WEBHOOK_SECRET: str | None = Field(default=None, repr=False)

    # AWS S3 private bucket for KYC documents. Leave the keys empty to use the
    # default AWS credential chain (e.g. an IAM role on EC2/ECS).
    AWS_REGION: str | None = None
    AWS_S3_BUCKET: str | None = None
    AWS_ACCESS_KEY_ID: str | None = None
    AWS_SECRET_ACCESS_KEY: str | None = Field(default=None, repr=False)
    S3_PRESIGNED_URL_EXPIRE_SECONDS: int = Field(default=300, ge=30, le=3600)
    KYC_MAX_UPLOAD_MB: int = Field(default=5, ge=1, le=25)

    # Student analytics thresholds and Refer & Earn configuration.
    ANALYTICS_PROFICIENCY_TARGET: int = Field(default=60, ge=0, le=100)
    ANALYTICS_COMPLETED_MOCK_EXAM_TARGET: int = Field(default=1, ge=0)
    ANALYTICS_PRACTICE_ACCURACY_TARGET: int = Field(default=70, ge=0, le=100)
    REFERRAL_FRONTEND_BASE_URL: str = "http://localhost:3000"
    REFERRAL_REWARD_AMOUNT: Decimal = Field(default=Decimal("500.00"), ge=0)
    REFERRAL_REWARD_CURRENCY: str = "INR"
    REFERRAL_MIN_SUBSCRIPTION_VALUE: Decimal = Field(default=Decimal("100.00"), ge=0)

    @model_validator(mode="after")
    def database_connection(self) -> "Settings":
        if self.DATABASE_URL:
            try:
                url = make_url(self.DATABASE_URL.strip().strip("'\""))
            except ArgumentError:
                raise ValueError(
                    "DATABASE_URL must look like postgresql://user:password@host:5432/dbname"
                ) from None
            if not url.drivername.startswith("postgres"):
                raise ValueError("DATABASE_URL must be a postgresql:// URL.")
            self.DB_HOST = url.host or self.DB_HOST
            self.DB_PORT = url.port or self.DB_PORT
            self.DB_NAME = url.database or self.DB_NAME
            self.DB_USER = url.username or self.DB_USER
            self.DB_PASSWORD = url.password or self.DB_PASSWORD
            sslmode = url.query.get("sslmode")
            if isinstance(sslmode, str):
                if sslmode not in _URL_SSLMODES:
                    raise ValueError(f"DATABASE_URL has an unknown sslmode: {sslmode}")
                self.DB_SSLMODE = _URL_SSLMODES[sslmode]
        missing = [name for name in ("DB_HOST", "DB_USER", "DB_PASSWORD") if not getattr(self, name)]
        if missing:
            raise ValueError(
                f"Database settings missing: {', '.join(missing)}. Set DB_HOST, DB_USER and DB_PASSWORD "
                "(see .env.example) or one DATABASE_URL=postgresql://user:password@host:5432/dbname."
            )
        if self.DB_SSL_CA_CERT:
            path = Path(self.DB_SSL_CA_CERT)
            if not path.is_absolute():
                path = BASE_DIR / path
            if not path.is_file():
                raise ValueError(
                    f"DB_SSL_CA_CERT file not found: {path}. Leave DB_SSL_CA_CERT empty unless you have a "
                    "CA bundle file (e.g. AWS RDS global-bundle.pem)."
                )
            self.DB_SSL_CA_CERT = str(path)
        return self

    @model_validator(mode="after")
    def signing_secrets(self) -> "Settings":
        if self.APP_ENV == "development" and not all(getattr(self, name) for name in _GENERATED_SECRETS):
            generated = _development_secrets()
            for name in _GENERATED_SECRETS:
                if not getattr(self, name):
                    setattr(self, name, generated[name])
        for name in _GENERATED_SECRETS:
            value = getattr(self, name)
            if not value:
                raise ValueError(f"{name} is required in production; {_SECRET_HINT}")
            if len(value) < 32:
                raise ValueError(f"{name} must be at least 32 characters; {_SECRET_HINT}")
            if self.APP_ENV == "production" and value.startswith(_PLACEHOLDER_PREFIX):
                raise ValueError(f"{name} still has the .env.example placeholder; {_SECRET_HINT}")
        return self

    @model_validator(mode="after")
    def console_otp_only_in_development(self) -> "Settings":
        # Printing OTPs to the console on a server would leak every login code.
        if self.OTP_DELIVERY_MODE == "console" and self.APP_ENV != "development":
            raise ValueError("OTP_DELIVERY_MODE=console is allowed only when APP_ENV=development.")
        return self

    @model_validator(mode="after")
    def credentialed_cors_needs_explicit_origins(self) -> "Settings":
        # The API accepts cookies cross-origin, so a wildcard would let any site use a session.
        if "*" in (origin.strip() for origin in self.CORS_ORIGINS.split(",")):
            raise ValueError("CORS_ORIGINS must list explicit origins, not '*'.")
        if self.REFRESH_COOKIE_SAMESITE == "none" and self.APP_ENV != "production":
            raise ValueError("REFRESH_COOKIE_SAMESITE=none needs a Secure cookie, i.e. APP_ENV=production.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
