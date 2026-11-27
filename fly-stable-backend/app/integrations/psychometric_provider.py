import hashlib
import hmac


class PsychometricProvider:
    """Provider-neutral webhook signature contract for future validated vendors."""

    @staticmethod
    def verify_webhook_signature(
        payload: bytes, signature: str | None, secret: str | None
    ) -> bool:
        if not secret or not signature:
            return False
        expected = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
        supplied = signature.removeprefix("sha256=")
        return hmac.compare_digest(expected, supplied)
