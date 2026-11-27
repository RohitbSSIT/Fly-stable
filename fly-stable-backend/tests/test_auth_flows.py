import unittest
from datetime import datetime, timedelta
from io import BytesIO
import smtplib
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError
from uuid import uuid4

from fastapi import HTTPException, Response
from pydantic import ValidationError
import hashlib
from sqlalchemy.dialects import postgresql
from starlette.requests import Request

from app.core.timezone import IST
from app.api.auth import (
    _request_otp,
    _password_matches,
    login,
    password_hash,
    request_email_otp,
    request_phone_otp,
    signup,
    verify_requested_otp,
    verify_email_otp,
    verify_phone_otp,
)
from app.api.deps import get_current_admin_user
from app.core.config import settings
from app.core.jwt import create_access_token, decode_access_token
from app.core.email import EmailDeliveryError, send_email_otp
from app.core.sms import SmsDeliveryError, send_phone_otp
from app.models.refresh_token import RefreshToken
from app.schemas.auth import (
    EmailOTPRequest,
    EmailOTPVerifyRequest,
    OTPRequest,
    OTPVerifyRequest,
    PhoneOTPRequest,
    PhoneOTPVerifyRequest,
    SignupRequest,
)
from app.services.auth_service import (
    InvalidRefreshTokenError,
    issue_refresh_token,
    rotate_refresh_token,
)
from app.services import rate_limit
from app.services.rate_limit import (
    LOGIN_FAILURES,
    _key_hash,
)
from app.services.otp_service import (
    OTPInvalidError,
    _deliver,
    generate_otp,
    hash_otp,
    verify_otp,
    verify_otp_hash,
)


class AuthenticationFlowTests(unittest.TestCase):
    def test_authentication_and_otp_routes_are_registered(self) -> None:
        from app.main import app

        paths = set(app.openapi()["paths"])
        self.assertTrue(
            {
                "/api/auth/signup",
                "/api/auth/login",
                "/api/auth/refresh",
                "/api/auth/logout",
                "/api/auth/logout-all",
                "/api/auth/me",
                "/api/auth/forgot-password",
                "/api/auth/reset-password",
                "/api/auth/change-password",
                "/api/otp/phone/request",
                "/api/otp/phone/verify",
                "/api/otp/email/request",
                "/api/otp/email/verify",
            }.issubset(paths)
        )
        self.assertNotIn("/api/otp/request", paths)
        self.assertNotIn("/api/otp/verify", paths)

    def test_channel_specific_otp_routes_use_the_correct_channel(self) -> None:
        db = Mock()
        with (
            patch("app.api.auth.request_otp") as request_otp,
            patch("app.api.auth.verify_requested_otp") as verify_otp,
        ):
            request_phone_otp(
                PhoneOTPRequest(
                    destination="+919876543210",
                    purpose="registration",
                ),
                db,
            )
            request_email_otp(
                EmailOTPRequest(
                    destination="student@example.com",
                    purpose="registration",
                ),
                db,
            )
            verify_phone_otp(
                None,
                Response(),
                PhoneOTPVerifyRequest(
                    destination="+919876543210",
                    purpose="registration",
                    code="123456",
                ),
                db,
            )
            verify_email_otp(
                None,
                Response(),
                EmailOTPVerifyRequest(
                    destination="student@example.com",
                    purpose="registration",
                    code="123456",
                ),
                db,
            )

        self.assertEqual(
            [call.args[0].channel for call in request_otp.call_args_list],
            ["phone", "email"],
        )
        self.assertEqual(
            [call.args[1].channel for call in verify_otp.call_args_list],
            ["phone", "email"],
        )

    def test_signup_requires_matching_password_confirmation(self) -> None:
        with self.assertRaises(ValidationError):
            SignupRequest(
                name="Aviation Student",
                email="student@example.com",
                phone="+919876543210",
                password="strong-password",
                password_confirmation="different-password",
            )

    def test_passwords_are_hashed_and_verified_with_argon2(self) -> None:
        encoded = password_hash.hash("a-strong-test-password")
        self.assertTrue(encoded.startswith("$argon2"))
        self.assertTrue(_password_matches("a-strong-test-password", encoded))
        self.assertFalse(_password_matches("wrong-password", encoded))

    def test_signup_requests_email_and_phone_verification(self) -> None:
        from app.models.student_profile import StudentProfile
        from app.models.user import User

        db = Mock()
        db.scalar.return_value = None

        def assign_id(value):
            if isinstance(value, (User, StudentProfile)) and value.id is None:
                value.id = uuid4()

        db.add.side_effect = assign_id
        payload = SignupRequest(
            name="Aviation Student",
            email="student@example.com",
            phone="+919876543210",
            password="strong-password",
            password_confirmation="strong-password",
        )

        with patch("app.api.auth._request_otp") as request_otp:
            response = signup(payload, db)

        requests = [
            call.args[1] for call in request_otp.call_args_list
        ]
        self.assertEqual(
            [
                (request.channel, request.destination, request.purpose)
                for request in requests
            ],
            [
                ("email", "student@example.com", "registration"),
                ("phone", "+919876543210", "registration"),
            ],
        )
        self.assertEqual(response.student_profile.user_id, response.id)

    def test_password_login_rejects_user_when_only_phone_is_verified(self) -> None:
        user = SimpleNamespace(
            id=uuid4(),
            role="student",
            status="active",
            email_verified=False,
            phone_verified=True,
            password_hash="stored-hash",
        )
        db = Mock()
        db.scalar.return_value = user
        with patch("app.api.auth.password_hash.verify", return_value=True), patch("app.api.auth.rate_limit"):
            with self.assertRaises(HTTPException) as raised:
                login(
                    SimpleNamespace(
                        username="student@example.com",
                        password="correct-password",
                    ),
                    db,
                )
        self.assertEqual(raised.exception.status_code, 401)

    def test_password_login_returns_access_and_refresh_tokens_for_verified_user(self) -> None:
        user = SimpleNamespace(
            id=uuid4(),
            role="student",
            status="active",
            email_verified=True,
            phone_verified=True,
            password_hash="stored-hash",
        )
        db = Mock()
        db.scalar.return_value = user
        with patch("app.api.auth.password_hash.verify", return_value=True), patch("app.api.auth.rate_limit"):
            response = login(
                SimpleNamespace(
                    username="student@example.com",
                    password="correct-password",
                ),
                db,
            )

        self.assertTrue(response.access_token)
        self.assertTrue(response.refresh_token)
        self.assertEqual(response.token_type, "bearer")
        self.assertGreater(response.expires_in, 0)

    def test_otp_login_waits_for_both_email_and_phone_verification(self) -> None:
        user = SimpleNamespace(
            id=uuid4(),
            status="active",
            email_verified=False,
            phone_verified=False,
        )
        db = Mock()
        db.scalar.return_value = user
        payload = OTPVerifyRequest(
            channel="phone",
            destination="+919876543210",
            purpose="login",
            code="123456",
        )

        with (
            patch("app.api.auth.verify_otp"),
            patch("app.api.auth._create_token_response") as create_tokens,
        ):
            response = verify_requested_otp(None, payload, db)

        self.assertTrue(user.phone_verified)
        self.assertFalse(user.email_verified)
        self.assertIsNone(response.access_token)
        create_tokens.assert_not_called()
        db.commit.assert_called_once_with()

    def test_refresh_tokens_are_random_and_only_the_hash_is_stored(self) -> None:
        db = Mock()
        user = SimpleNamespace(id=uuid4())

        token = issue_refresh_token(db, user, None)

        stored_token = db.add.call_args.args[0]
        self.assertIsInstance(stored_token, RefreshToken)
        self.assertNotEqual(stored_token.token_hash, token)
        self.assertEqual(len(token), 64)

    def test_test_client_host_does_not_break_auth_metadata(self) -> None:
        request = Request(
            {
                "type": "http",
                "asgi": {"version": "3.0"},
                "http_version": "1.1",
                "method": "POST",
                "scheme": "http",
                "path": "/api/auth/login",
                "raw_path": b"/api/auth/login",
                "query_string": b"",
                "headers": [(b"user-agent", b"test-client")],
                "client": ("testclient", 8000),
                "server": ("testserver", 80),
            }
        )
        db = Mock()

        issue_refresh_token(db, SimpleNamespace(id=uuid4()), request)

        self.assertIsNone(db.add.call_args.args[0].ip_address)
        self.assertEqual(rate_limit.client_ip(request), "unknown")

    def test_refresh_rotation_revokes_the_old_token(self) -> None:
        raw_token = "r" * 64
        user_id = uuid4()
        stored_token = RefreshToken(
            user_id=user_id,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            expires_at=datetime.now(IST) + timedelta(days=1),
        )
        user = SimpleNamespace(id=user_id, status="active", role="student")
        db = Mock()
        db.scalar.side_effect = [user_id, user, stored_token]

        rotated_user, rotated_token = rotate_refresh_token(db, raw_token, None)

        self.assertIs(rotated_user, user)
        self.assertNotEqual(rotated_token, raw_token)
        self.assertIsNotNone(stored_token.revoked_at)
        db.commit.assert_called_once_with()

    def test_reuse_of_a_revoked_refresh_token_is_rejected(self) -> None:
        stored_token = RefreshToken(
            user_id=uuid4(),
            token_hash="0" * 64,
            expires_at=datetime.now(IST) + timedelta(days=1),
            revoked_at=datetime.now(IST),
        )
        db = Mock()
        db.scalar.side_effect = [stored_token.user_id, None, stored_token]

        with self.assertRaises(InvalidRefreshTokenError):
            rotate_refresh_token(db, "old-token", None)
        db.commit.assert_called_once_with()

    def test_admin_dependency_rejects_students(self) -> None:
        db = Mock()
        user = SimpleNamespace(id=uuid4(), role="student", status="active")
        db.get.return_value = user
        with self.assertRaises(HTTPException) as raised:
            get_current_admin_user(create_access_token(str(user.id)), db)
        self.assertEqual(raised.exception.status_code, 403)

    def test_otp_is_six_digits_and_hash_verifies_without_storing_code(self) -> None:
        with patch.object(settings, "OTP_HASH_SECRET", "x" * 48):
            code = generate_otp()
            stored_hash = hash_otp(code)
            self.assertEqual(len(code), 6)
            self.assertTrue(code.isdigit())
            self.assertNotEqual(stored_hash, code)
            self.assertTrue(verify_otp_hash(code, stored_hash))
            self.assertFalse(verify_otp_hash("000000", stored_hash))

    def test_invalid_otp_increments_and_persists_attempt_count(self) -> None:
        record = SimpleNamespace(
            attempts=0,
            expires_at=datetime.now(IST) + timedelta(minutes=5),
            otp_hash="0" * 64,
            verified_at=None,
        )
        db = Mock()
        db.scalar.return_value = record

        with patch.object(settings, "OTP_HASH_SECRET", "x" * 48):
            with self.assertRaises(OTPInvalidError):
                verify_otp(
                    db,
                    uuid4(),
                    "email",
                    "student@example.com",
                    "123456",
                    "registration",
                )

        self.assertEqual(record.attempts, 1)
        db.commit.assert_called_once_with()

    def test_rate_limit_key_is_hashed_and_exhausted_budget_returns_429(self) -> None:
        key = _key_hash(LOGIN_FAILURES, "Student@Example.com|203.0.113.5")
        self.assertEqual(len(key), 64)
        self.assertNotIn("student@example.com", key)
        self.assertEqual(key, _key_hash(LOGIN_FAILURES, "student@example.com|203.0.113.5"))

        db = Mock()
        db.scalar.return_value = SimpleNamespace(
            hits=LOGIN_FAILURES.max_hits,
            window_started_at=datetime.now(IST) - timedelta(minutes=5),
        )
        with self.assertRaises(HTTPException) as raised:
            rate_limit.ensure_not_exhausted(db, LOGIN_FAILURES, "student@example.com|203.0.113.5")
        self.assertEqual(raised.exception.status_code, 429)
        self.assertGreater(int(raised.exception.headers["Retry-After"]), 0)

        db.scalar.return_value = SimpleNamespace(
            hits=LOGIN_FAILURES.max_hits,
            window_started_at=datetime.now(IST) - LOGIN_FAILURES.window - timedelta(seconds=1),
        )
        rate_limit.ensure_not_exhausted(db, LOGIN_FAILURES, "student@example.com|203.0.113.5")

    def test_rate_limit_counter_upsert_compiles_for_postgresql(self) -> None:
        db = Mock()
        db.execute.return_value.one.return_value = (1, datetime.now(IST))
        rate_limit.hit(db, LOGIN_FAILURES, "a")

        statement = db.execute.call_args_list[0].args[0]
        compiled_sql = str(statement.compile(dialect=postgresql.dialect()))
        self.assertIn("ON CONFLICT", compiled_sql)
        self.assertIn("RETURNING", compiled_sql)
        db.commit.assert_called_once_with()

    def test_email_delivery_failure_is_reported_without_sending_real_email(self) -> None:
        env = {
            "SMTP_HOST": "smtp.example.com",
            "SMTP_PORT": 587,
            "SMTP_USER": "sender@example.com",
            "SMTP_PASSWORD": "test-placeholder",
            "SMTP_FROM": "sender@example.com",
        }
        with (
            patch.multiple(settings, **env),
            patch(
                "app.core.email.smtplib.SMTP",
                side_effect=smtplib.SMTPException("provider unavailable"),
            ),
        ):
            with self.assertRaises(EmailDeliveryError):
                send_email_otp("student@example.com", "123456")

    def test_email_delivery_uses_implicit_tls_on_port_465(self) -> None:
        env = {
            "SMTP_HOST": "smtp.example.com",
            "SMTP_PORT": 465,
            "SMTP_USER": "sender@example.com",
            "SMTP_PASSWORD": "test-placeholder",
            "SMTP_FROM": "sender@example.com",
        }
        server = Mock()
        server_context = Mock()
        server_context.__enter__ = Mock(return_value=server)
        server_context.__exit__ = Mock(return_value=False)
        with (
            patch.multiple(settings, **env),
            patch("app.core.email.smtplib.SMTP_SSL", return_value=server_context) as smtp_ssl,
        ):
            send_email_otp("student@example.com", "123456")

        smtp_ssl.assert_called_once()
        server.starttls.assert_not_called()
        server.login.assert_called_once_with("sender@example.com", "test-placeholder")
        server.send_message.assert_called_once()

    def test_sms_delivery_failure_is_reported_without_network_access(self) -> None:
        env = {
            "TWILIO_ACCOUNT_SID": "test-account",
            "TWILIO_AUTH_TOKEN": "test-placeholder",
            "TWILIO_FROM_NUMBER": "+10000000000",
        }
        with (
            patch.multiple(settings, **env),
            patch("app.core.sms.urlopen", side_effect=URLError("offline")),
        ):
            with self.assertRaises(SmsDeliveryError):
                send_phone_otp("+919876543210", "123456")

    def test_phone_otp_request_does_not_call_twilio_again(self) -> None:
        user = SimpleNamespace(id=uuid4(), status="active")
        record = SimpleNamespace(expires_at=datetime.now(IST))
        db = Mock()
        db.scalar.return_value = user

        with (
            patch.multiple(settings, APP_ENV="development", OTP_DELIVERY_MODE="console"),
            patch(
                "app.api.auth.create_otp",
                return_value=(record, "052587"),
            ) as create_otp_mock,
            patch("app.services.otp_service.send_phone_otp") as twilio_send,
        ):
            _request_otp(
                db,
                OTPRequest(
                    channel="phone",
                    destination="8805593393",
                    purpose="reset",
                ),
            )

        create_otp_mock.assert_called_once()
        twilio_send.assert_not_called()

    def test_console_mode_prints_phone_and_email_codes_without_sending(self) -> None:
        with (
            patch.multiple(settings, APP_ENV="development", OTP_DELIVERY_MODE="console"),
            patch("app.services.otp_service.send_phone_otp") as twilio_send,
            patch("app.services.otp_service.send_email_otp") as smtp_send,
            patch("builtins.print") as console_print,
        ):
            _deliver("phone", "registration", "8805593393", "052587")
            _deliver("email", "registration", "pilot@example.com", "614233")

        twilio_send.assert_not_called()
        smtp_send.assert_not_called()
        printed = " ".join(str(call) for call in console_print.call_args_list)
        self.assertIn("052587", printed)
        self.assertIn("614233", printed)

    def test_phone_otp_sms_mode_uses_twilio(self) -> None:
        with (
            patch.object(settings, "OTP_DELIVERY_MODE", "sms"),
            patch("app.services.otp_service.send_phone_otp") as twilio_send,
        ):
            _deliver("phone", "registration", "+919876543210", "123456")

        twilio_send.assert_called_once_with("+919876543210", "123456")

    def test_sms_delivery_logs_twilio_error_code(self) -> None:
        env = {
            "TWILIO_ACCOUNT_SID": "test-account",
            "TWILIO_AUTH_TOKEN": "test-placeholder",
            "TWILIO_FROM_NUMBER": "+10000000000",
        }
        error = HTTPError(
            "https://api.twilio.com",
            422,
            "Unprocessable Entity",
            {},
            BytesIO(b'{"code": 21608, "message": "test error"}'),
        )
        with (
            patch.multiple(settings, **env),
            patch("app.core.sms.urlopen", side_effect=error),
            self.assertLogs("app.core.sms", level="WARNING") as captured,
        ):
            with self.assertRaises(SmsDeliveryError):
                send_phone_otp("+919876543210", "123456")

        self.assertIn("HTTP 422", captured.output[0])
        self.assertIn("21608", captured.output[0])

    def test_access_token_has_a_valid_access_type_and_subject(self) -> None:
        token = create_access_token("test-user")
        claims = decode_access_token(token)
        self.assertEqual(claims["sub"], "test-user")
        self.assertEqual(claims["type"], "access")


if __name__ == "__main__":
    unittest.main()
