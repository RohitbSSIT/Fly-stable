"""Sign in with Google / Apple, with ID tokens signed by a locally generated key (no provider calls)."""

import time
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core.config import settings
from app.core.session_cookie import CSRF_HEADER, CSRF_VALUE, REFRESH_COOKIE
from tests.postgres_support import PostgresTestCase, requires_postgres

GOOGLE_CLIENT = "test-client.apps.googleusercontent.com"
APPLE_CLIENT = "com.flystable.web.test"
PROVIDER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def id_token(provider: str = "google", *, key=PROVIDER_KEY, **overrides) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com" if provider == "google" else "https://appleid.apple.com",
        "aud": GOOGLE_CLIENT if provider == "google" else APPLE_CLIENT,
        "sub": "provider-user-1",
        "email": "aviator@example.com",
        "email_verified": True if provider == "google" else "true",
        "iat": now,
        "exp": now + 600,
        "nonce": "nonce-1",
    }
    if provider == "google":
        claims["name"] = "Asha Aviator"
    claims.update(overrides)
    claims = {name: value for name, value in claims.items() if value is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "test-key"})


@requires_postgres
class OAuthSignInTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.client.cookies.clear()
        for patcher in (
            patch.object(settings, "GOOGLE_CLIENT_ID", GOOGLE_CLIENT),
            patch.object(settings, "APPLE_CLIENT_ID", APPLE_CLIENT),
            # The provider's JWKS endpoint is replaced by the local public key.
            patch("app.services.oauth_service._signing_key", return_value=PROVIDER_KEY.public_key()),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def sign_in(self, token: str, provider: str = "google", nonce: str | None = "nonce-1", **body):
        return self.api(
            "POST",
            f"/api/auth/oauth/{provider}",
            json={"id_token": token, "nonce": nonce, **body},
            headers={CSRF_HEADER: CSRF_VALUE},
        )

    def test_new_identity_completes_with_a_verified_phone(self) -> None:
        first = self.ok(self.sign_in(id_token()))
        self.assertEqual((first["status"], first["email"], first["name"]), ("phone_required", "aviator@example.com", "Asha Aviator"))
        self.assertIsNone(first["access_token"])

        created = self.ok(
            self.api(
                "POST",
                "/api/auth/oauth/complete",
                json={"signup_token": first["signup_token"], "name": "Asha Aviator", "phone": "9876500021"},
            ),
            201,
        )
        self.assertEqual((created["status"], created["phone"]), ("verify_phone", "9876500021"))
        # The phone is not verified yet, so signing in again only re-sends the code.
        self.assertEqual(self.ok(self.sign_in(id_token()))["status"], "verify_phone")

        self.ok(
            self.api(
                "POST",
                "/api/otp/phone/verify",
                json={
                    "destination": "9876500021",
                    "purpose": "registration",
                    "code": self.codes["phone:registration:9876500021"],
                },
            )
        )
        signed_in = self.sign_in(id_token())
        tokens = self.ok(signed_in)
        self.assertEqual(tokens["status"], "signed_in")
        self.assertIsNone(tokens["refresh_token"])  # browser client: it is in the httpOnly cookie
        self.assertIn(f"{REFRESH_COOKIE}=", signed_in.headers["set-cookie"])
        me = self.ok(self.api("GET", "/api/auth/me", tokens["access_token"]))
        self.assertEqual((me["email"], me["role"], me["email_verified"], me["phone_verified"]), ("aviator@example.com", "student", True, True))

    def test_verified_email_links_an_existing_account(self) -> None:
        self.register("aviator@example.com", "9876500022")
        tokens = self.ok(self.sign_in(id_token("apple", sub="apple-user-9", name=None), provider="apple"))
        self.assertEqual(tokens["status"], "signed_in")
        rows = self.sql("SELECT provider, subject FROM oauth_identities").all()
        self.assertEqual([tuple(row) for row in rows], [("apple", "apple-user-9")])
        # Later sign-ins follow the provider's account id, even if the email there changes.
        again = self.ok(self.sign_in(id_token("apple", sub="apple-user-9", email="new@example.com"), provider="apple"))
        self.assertEqual(again["status"], "signed_in")

    def test_unverified_or_missing_email_is_not_linked(self) -> None:
        self.register("aviator@example.com", "9876500023")
        response = self.sign_in(id_token(email_verified=False))
        self.assertEqual(response.status_code, 400)
        self.assertIn("no verified email", response.json()["detail"])
        self.assertEqual(self.sign_in(id_token(email=None)).status_code, 400)
        self.assertEqual(self.sql("SELECT count(*) FROM oauth_identities").scalar_one(), 0)

    def test_tokens_that_fail_verification_are_rejected(self) -> None:
        now = int(time.time())
        bad_tokens = {
            "other signing key": id_token(key=OTHER_KEY),
            "other audience": id_token(aud="someone-elses-client"),
            "other issuer": id_token(iss="https://evil.example"),
            "expired": id_token(iat=now - 7200, exp=now - 3600),
            "no subject": id_token(sub=None),
        }
        for reason, token in bad_tokens.items():
            with self.subTest(reason):
                self.assertEqual(self.sign_in(token).status_code, 401)
        with self.subTest("nonce mismatch"):
            self.assertEqual(self.sign_in(id_token(), nonce="another-nonce").status_code, 401)
        with self.subTest("hs256 token signed with a guessable secret"):
            forged = jwt.encode({"sub": "x", "aud": GOOGLE_CLIENT}, "a-guessable-shared-secret-of-32-bytes", algorithm="HS256")
            self.assertEqual(self.sign_in(forged).status_code, 401)
        self.assertEqual(self.sql("SELECT count(*) FROM users").scalar_one(), 0)

    def test_unconfigured_provider_and_deactivated_account(self) -> None:
        with patch.object(settings, "APPLE_CLIENT_ID", None):
            response = self.sign_in(id_token("apple"), provider="apple")
        self.assertEqual((response.status_code, response.json()["detail"]), (503, "Apple sign-in is not configured."))
        self.assertEqual(self.sign_in(id_token(), provider="facebook").status_code, 422)

        self.register("aviator@example.com", "9876500024")
        self.sql("UPDATE users SET status = 'inactive'")
        self.assertEqual(self.sign_in(id_token()).status_code, 403)

    def test_signup_token_is_checked(self) -> None:
        first = self.ok(self.sign_in(id_token()))
        self.register("pilot@example.com", "9876500025")
        cases = {
            "tampered": (first["signup_token"][:-2] + "xx", "9876500026", 400),
            "access token instead": (self.login("pilot@example.com"), "9876500026", 400),
            "phone already used": (first["signup_token"], "9876500025", 409),
        }
        for reason, (token, phone, expected) in cases.items():
            with self.subTest(reason):
                response = self.api(
                    "POST",
                    "/api/auth/oauth/complete",
                    json={"signup_token": token, "name": "Asha Aviator", "phone": phone},
                )
                self.assertEqual(response.status_code, expected, response.text)
        self.assertEqual(self.sql("SELECT count(*) FROM oauth_identities").scalar_one(), 0)

    def complete_new_account(self, token: str, provider: str, phone: str) -> None:
        """A provider identity with no account yet: add and verify the mobile number."""
        started = self.ok(self.sign_in(token, provider=provider))
        self.assertEqual(started["status"], "phone_required")
        self.ok(
            self.api(
                "POST",
                "/api/auth/oauth/complete",
                json={"signup_token": started["signup_token"], "name": "Asha Aviator", "phone": phone},
            ),
            201,
        )
        self.ok(
            self.api(
                "POST",
                "/api/otp/phone/verify",
                json={"destination": phone, "purpose": "registration", "code": self.codes[f"phone:registration:{phone}"]},
            )
        )

    def test_google_and_apple_with_one_email_share_one_student_account(self) -> None:
        self.complete_new_account(id_token(), "google", "9876500031")
        apple = self.ok(self.sign_in(id_token("apple", sub="apple-user-1", name=None), provider="apple"))
        self.assertEqual(apple["status"], "signed_in")
        google = self.ok(self.sign_in(id_token()))
        self.assertEqual(google["status"], "signed_in")
        self.assertEqual(self.sql("SELECT count(*) FROM users").scalar_one(), 1)
        rows = self.sql("SELECT provider FROM oauth_identities ORDER BY provider").scalars().all()
        self.assertEqual(rows, ["apple", "google"])
        # Email and password sign-in is unaffected for an account created this way: it has no
        # password the student knows, so it uses "Forgot password?" to add one.
        self.assertEqual(
            self.api("POST", "/api/auth/login", data={"username": "aviator@example.com", "password": "guess"}).status_code,
            401,
        )

    def test_social_session_refreshes_and_signs_out_like_a_password_session(self) -> None:
        self.complete_new_account(id_token(), "google", "9876500032")
        self.ok(self.sign_in(id_token()))
        first_cookie = self.client.cookies.get(REFRESH_COOKIE)
        csrf = {CSRF_HEADER: CSRF_VALUE}
        refreshed = self.ok(self.api("POST", "/api/auth/refresh", headers=csrf))
        self.assertNotEqual(self.client.cookies.get(REFRESH_COOKIE), first_cookie)  # rotated
        self.assertEqual(self.ok(self.api("GET", "/api/auth/me", refreshed["access_token"]))["email"], "aviator@example.com")
        self.ok(self.api("POST", "/api/auth/logout", refreshed["access_token"], headers=csrf))
        self.assertEqual(self.api("POST", "/api/auth/refresh", headers=csrf).status_code, 401)

    def test_completing_sign_up_never_duplicates_an_account(self) -> None:
        self.register("pilot@example.com", "9876500033")
        started = self.ok(self.sign_in(id_token()))
        complete = {"signup_token": started["signup_token"], "name": "Asha Aviator"}
        # The mobile number already belongs to another student.
        taken = self.api("POST", "/api/auth/oauth/complete", json={**complete, "phone": "9876500033"})
        self.assertEqual(taken.status_code, 409)
        self.ok(self.api("POST", "/api/auth/oauth/complete", json={**complete, "phone": "9876500034"}), 201)
        # Submitting the same sign-up again (double click, second tab) creates nothing new.
        again = self.api("POST", "/api/auth/oauth/complete", json={**complete, "phone": "9876500035"})
        self.assertEqual(again.status_code, 409)
        self.assertEqual(self.sql("SELECT count(*) FROM users").scalar_one(), 2)
        self.assertEqual(self.sql("SELECT count(*) FROM oauth_identities").scalar_one(), 1)
