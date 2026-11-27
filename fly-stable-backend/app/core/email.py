import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings


logger = logging.getLogger(__name__)
SMTP_TIMEOUT_SECONDS = 10
SMTP_IMPLICIT_TLS_PORT = 465


class EmailConfigurationError(RuntimeError):
    pass


class EmailDeliveryError(RuntimeError):
    pass


def send_email_otp(email: str, otp: str) -> None:
    _send_email(
        email,
        "Your Fly Stable login verification code",
        (
            f"Your Fly Stable verification code is {otp}. "
            f"It expires in {settings.OTP_EXPIRE_MINUTES} minutes."
        ),
    )


def send_password_reset_otp(email: str, otp: str) -> None:
    _send_email(
        email,
        "Reset your Fly Stable password",
        (
            f"Your Fly Stable password reset code is {otp}. "
            f"It expires in {settings.OTP_EXPIRE_MINUTES} minutes. "
            "If you did not request a password reset, you can ignore this email."
        ),
    )


def send_admin_setup_otp(email: str, otp: str) -> None:
    _send_email(
        email,
        "Your Fly Stable Command Center verification code",
        (
            f"Your Command Center setup code is {otp}. "
            f"It expires in {settings.OTP_EXPIRE_MINUTES} minutes. "
            "Use the account setup option on the Fly Stable admin sign-in page to set your password. "
            "If you did not apply for admin access or request a code, you can ignore this email."
        ),
    )


def send_admin_signup_otp(email: str, otp: str) -> None:
    _send_email(
        email,
        "Verify your Fly Stable admin access request",
        (
            f"Your email verification code is {otp}. "
            f"It expires in {settings.OTP_EXPIRE_MINUTES} minutes. "
            "Enter it on the Request admin access page with the password you chose. "
            "If you did not apply, you can ignore this email."
        ),
    )


def send_email(email: str, subject: str, body: str) -> None:
    """Send a plain-text email through SMTP; raises EmailConfigurationError / EmailDeliveryError."""
    _send_email(email, subject, body)


def smtp_configured() -> bool:
    return all((settings.SMTP_HOST, settings.SMTP_USER, settings.SMTP_PASSWORD, settings.SMTP_FROM))


def _send_email(email: str, subject: str, body: str) -> None:
    if not smtp_configured():
        raise EmailConfigurationError(
            "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM."
        )

    message = EmailMessage()
    message["Subject"] = subject
    message["To"] = email
    try:
        message["From"] = settings.SMTP_FROM
    except ValueError as error:
        raise EmailConfigurationError("SMTP_FROM must be a valid email address.") from error
    message.set_content(body)

    tls_context = ssl.create_default_context()
    implicit_tls = settings.SMTP_PORT == SMTP_IMPLICIT_TLS_PORT
    try:
        if implicit_tls:
            server_context = smtplib.SMTP_SSL(
                settings.SMTP_HOST,
                settings.SMTP_PORT,
                timeout=SMTP_TIMEOUT_SECONDS,
                context=tls_context,
            )
        else:
            server_context = smtplib.SMTP(
                settings.SMTP_HOST, settings.SMTP_PORT, timeout=SMTP_TIMEOUT_SECONDS
            )

        with server_context as server:
            if not implicit_tls:
                server.starttls(context=tls_context)
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        logger.warning("The SMTP email request failed (%s).", type(error).__name__)
        raise EmailDeliveryError("The email provider could not accept the message.") from error
