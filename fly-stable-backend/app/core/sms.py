import base64
import json
import logging
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import settings


logger = logging.getLogger(__name__)
TWILIO_TIMEOUT_SECONDS = 10


class SmsConfigurationError(RuntimeError):
    pass


class SmsDeliveryError(RuntimeError):
    pass


def send_phone_otp(phone: str, otp: str) -> None:
    account_sid = settings.TWILIO_ACCOUNT_SID
    if not all((account_sid, settings.TWILIO_AUTH_TOKEN, settings.TWILIO_FROM_NUMBER)):
        raise SmsConfigurationError(
            "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER."
        )

    recipient = (
        phone if phone.startswith("+") else f"{settings.TWILIO_DEFAULT_COUNTRY_CODE}{phone.lstrip('0')}"
    )
    credentials = base64.b64encode(
        f"{account_sid}:{settings.TWILIO_AUTH_TOKEN}".encode()
    ).decode("ascii")
    request = Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Messages.json",
        data=urlencode(
            {
                "To": recipient,
                "From": settings.TWILIO_FROM_NUMBER,
                "Body": (
                    f"Your Fly Stable verification code is {otp}. "
                    f"It expires in {settings.OTP_EXPIRE_MINUTES} minutes."
                ),
            }
        ).encode("utf-8"),
        headers={
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )

    # urlopen raises HTTPError for every non-2xx response.
    try:
        with urlopen(request, timeout=TWILIO_TIMEOUT_SECONDS):
            pass
    except HTTPError as error:
        try:
            response_body = json.loads(error.read().decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            response_body = None
        error_code = response_body.get("code") if isinstance(response_body, dict) else None
        logger.warning(
            "Twilio rejected the SMS request with HTTP %s (error code: %s).",
            error.code,
            error_code if isinstance(error_code, (int, str)) else "unknown",
        )
        raise SmsDeliveryError("Twilio rejected the SMS request.") from error
    except (URLError, OSError) as error:
        logger.warning("The Twilio SMS request could not be completed.")
        raise SmsDeliveryError("The SMS provider could not be reached.") from error
