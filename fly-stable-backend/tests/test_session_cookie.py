"""Browser sessions: refresh token in an httpOnly cookie, guarded by the CSRF header and CORS."""

import unittest
from unittest.mock import patch

from fastapi import Response
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.core.session_cookie import CSRF_HEADER, CSRF_VALUE, REFRESH_COOKIE, set_refresh_cookie
from tests.postgres_support import PASSWORD, PostgresTestCase, requires_postgres

BROWSER = {CSRF_HEADER: CSRF_VALUE}


@requires_postgres
class SessionCookieTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.client.cookies.clear()
        self.addCleanup(self.client.cookies.clear)
        self.register("pilot@example.com", "9876500011")
        self.client.cookies.clear()

    def browser_login(self):
        return self.api(
            "POST",
            "/api/auth/login",
            data={"username": "pilot@example.com", "password": PASSWORD},
            headers=dict(BROWSER),
        )

    def refresh_with_cookie(self, token: str):
        """Refresh presenting exactly this cookie; the jar is emptied so no other cookie rides along."""
        self.client.cookies.clear()
        return self.api("POST", "/api/auth/refresh", headers={**BROWSER, "Cookie": f"{REFRESH_COOKIE}={token}"})

    def test_browser_login_sets_an_httponly_cookie_and_hides_the_token(self) -> None:
        response = self.browser_login()
        body = self.ok(response)
        self.assertIsNone(body["refresh_token"])
        self.assertTrue(body["access_token"])
        cookie = response.headers["set-cookie"]
        self.assertIn(f"{REFRESH_COOKIE}=", cookie)
        for attribute in ("HttpOnly", "Path=/api/auth", "SameSite=lax", "Max-Age=604800"):
            self.assertIn(attribute, cookie)
        self.assertNotIn("Secure", cookie)  # development; production adds Secure

    def test_refresh_rotates_the_cookie_and_detects_reuse(self) -> None:
        self.browser_login()
        first = self.client.cookies.get(REFRESH_COOKIE)
        refreshed = self.ok(self.api("POST", "/api/auth/refresh", headers=dict(BROWSER)))
        self.assertIsNone(refreshed["refresh_token"])
        second = self.client.cookies.get(REFRESH_COOKIE)
        self.assertNotEqual(first, second)

        reused = self.refresh_with_cookie(first)
        self.assertEqual(reused.status_code, 401)
        self.assertIn(f'{REFRESH_COOKIE}=""', reused.headers["set-cookie"])  # dead cookie removed
        # Re-use revoked every session, including the newest token.
        self.assertEqual(self.refresh_with_cookie(second).status_code, 401)

    def test_cookie_without_the_csrf_header_is_refused(self) -> None:
        self.browser_login()
        response = self.api("POST", "/api/auth/refresh")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.api("POST", "/api/auth/refresh", headers=dict(BROWSER)).status_code, 200)

    def test_refresh_without_any_token_is_401(self) -> None:
        self.assertEqual(self.api("POST", "/api/auth/refresh", headers=dict(BROWSER)).status_code, 401)

    def test_logout_revokes_the_session_and_clears_the_cookie(self) -> None:
        access = self.ok(self.browser_login())["access_token"]
        cookie = self.client.cookies.get(REFRESH_COOKIE)
        response = self.api("POST", "/api/auth/logout", access, headers=dict(BROWSER))
        self.ok(response)
        self.assertIn(f'{REFRESH_COOKIE}=""', response.headers["set-cookie"])
        self.assertEqual(self.refresh_with_cookie(cookie).status_code, 401)

    def test_api_clients_without_the_header_keep_body_tokens(self) -> None:
        tokens = self.ok(self.api("POST", "/api/auth/login", data={"username": "pilot@example.com", "password": PASSWORD}))
        self.assertTrue(tokens["refresh_token"])
        self.assertIsNone(self.client.cookies.get(REFRESH_COOKIE))
        rotated = self.ok(self.api("POST", "/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}))
        self.assertTrue(rotated["refresh_token"])

    def test_otp_login_also_uses_the_cookie(self) -> None:
        self.ok(
            self.api(
                "POST",
                "/api/otp/email/request",
                json={"destination": "pilot@example.com", "purpose": "login"},
            ),
            202,
        )
        response = self.api(
            "POST",
            "/api/otp/email/verify",
            json={
                "destination": "pilot@example.com",
                "purpose": "login",
                "code": self.codes["email:login:pilot@example.com"],
            },
            headers=dict(BROWSER),
        )
        body = self.ok(response)
        self.assertTrue(body["access_token"])
        self.assertIsNone(body["refresh_token"])
        self.assertTrue(self.client.cookies.get(REFRESH_COOKIE))

    def test_cors_allows_credentials_only_for_configured_origins(self) -> None:
        preflight = {
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-requested-with,content-type",
        }
        allowed = self.client.options("/api/auth/refresh", headers={"Origin": "http://localhost:5173", **preflight})
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.headers["access-control-allow-origin"], "http://localhost:5173")
        self.assertEqual(allowed.headers["access-control-allow-credentials"], "true")

        foreign = self.client.options("/api/auth/refresh", headers={"Origin": "https://evil.example", **preflight})
        self.assertEqual(foreign.status_code, 400)
        self.assertNotIn("access-control-allow-origin", foreign.headers)


class SessionCookieSettingsTests(unittest.TestCase):
    def test_production_cookie_is_secure(self) -> None:
        response = Response()
        with patch.object(settings, "APP_ENV", "production"):
            set_refresh_cookie(response, "t" * 64)
        self.assertIn("Secure", response.headers["set-cookie"])
        self.assertIn("HttpOnly", response.headers["set-cookie"])

    def test_wildcard_cors_and_insecure_samesite_none_are_rejected(self) -> None:
        base = dict(settings.model_dump(), _env_file=None)
        with self.assertRaises(ValidationError):
            Settings(**{**base, "CORS_ORIGINS": "https://flystable.com,*"})
        with self.assertRaises(ValidationError):
            Settings(**{**base, "APP_ENV": "development", "REFRESH_COOKIE_SAMESITE": "none"})
