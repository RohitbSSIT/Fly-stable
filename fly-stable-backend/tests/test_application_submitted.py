"""MED-03: APPLICATION_SUBMITTED reaches the admins once, when email and phone are both verified."""

import threading
from unittest.mock import patch

from tests.postgres_support import PASSWORD, PostgresTestCase, requires_postgres

INBOX = "/api/admin/notifications?event_type=APPLICATION_SUBMITTED"


@requires_postgres
class ApplicationSubmittedTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("app-admin@example.com", "9000000051", admin=True)

    def signup(self, email: str, phone: str) -> None:
        self.ok(self.api("POST", "/api/auth/signup", json={
            "name": "Asha Pilot", "email": email, "phone": phone,
            "password": PASSWORD, "password_confirmation": PASSWORD,
        }), 201)

    def verify(self, channel: str, destination: str, purpose: str = "registration"):
        return self.api("POST", f"/api/otp/{channel}/verify", json={
            "destination": destination, "purpose": purpose, "code": self.codes[f"{channel}:{purpose}:{destination}"],
        })

    def submitted(self) -> list[dict]:
        return self.ok(self.api("GET", INBOX, self.admin))

    def test_fires_once_after_both_verifications_and_never_before(self) -> None:
        self.signup("asha@example.com", "9876500051")
        self.assertEqual(self.submitted(), [])  # account created, nothing verified
        self.ok(self.verify("email", "asha@example.com"))
        self.assertEqual(self.submitted(), [])  # only email verified
        self.ok(self.verify("phone", "9876500051"))
        notices = self.submitted()
        self.assertEqual(len(notices), 1)
        self.assertEqual(notices[0]["metadata"]["student_name"], "Asha Pilot")
        # A later phone-login code (already verified) is not a new application.
        self.ok(self.api("POST", "/api/otp/phone/request", json={"destination": "9876500051", "purpose": "login"}), 202)
        self.ok(self.verify("phone", "9876500051", "login"))
        self.assertEqual(len(self.submitted()), 1)

    def test_simultaneous_email_and_phone_verification_fires_exactly_once(self) -> None:
        self.signup("bina@example.com", "9876500052")
        barrier = threading.Barrier(2)
        results = []

        def verify(channel, destination):
            barrier.wait()
            results.append(self.verify(channel, destination).status_code)

        threads = [
            threading.Thread(target=verify, args=("email", "bina@example.com")),
            threading.Thread(target=verify, args=("phone", "9876500052")),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(results), [200, 200])
        self.assertEqual(len(self.submitted()), 1)

    def test_linking_google_completes_a_phone_verified_application_once(self) -> None:
        self.signup("chitra@example.com", "9876500053")
        self.ok(self.verify("phone", "9876500053"))
        self.assertEqual(self.submitted(), [])
        from app.services import oauth_service

        identity = oauth_service.ProviderIdentity(
            provider="google", subject="google-chitra", email="chitra@example.com", email_verified=True, name="Chitra",
        )
        with patch.object(oauth_service, "verify_id_token", return_value=identity):
            for _ in range(2):
                self.api("POST", "/api/auth/oauth/google", json={"id_token": "x" * 30}, headers={"X-Requested-With": "fly-stable"})
        self.assertEqual(len(self.submitted()), 1)
