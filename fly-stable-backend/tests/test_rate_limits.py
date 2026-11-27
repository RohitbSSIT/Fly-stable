"""Database-backed rate limits return 429 with Retry-After (run against a disposable PostgreSQL database)."""

from uuid import uuid4

from app.services.rate_limit import FILE_UPLOAD, LOGIN_FAILURES, PRACTICE_ANSWER, SIGNUP
from tests.postgres_support import PASSWORD, PostgresTestCase, requires_postgres


@requires_postgres
class RateLimitTests(PostgresTestCase):
    def assert_too_many(self, response) -> None:
        self.assertEqual(response.status_code, 429, response.text)
        self.assertGreater(int(response.headers["Retry-After"]), 0)

    def test_failed_logins_lock_the_identifier_and_success_resets_the_count(self) -> None:
        self.register("pilot@example.com", "9876500001")

        def attempt(password: str):
            return self.api("POST", "/api/auth/login", data={"username": "pilot@example.com", "password": password})

        for _ in range(LOGIN_FAILURES.max_hits - 1):
            self.assertEqual(attempt("wrong-password").status_code, 401)
        self.ok(attempt(PASSWORD))  # a success clears the failures
        for _ in range(LOGIN_FAILURES.max_hits):
            self.assertEqual(attempt("wrong-password").status_code, 401)

        locked = attempt(PASSWORD)
        self.assert_too_many(locked)
        self.assertIn("Too many failed sign-in attempts", locked.json()["detail"])
        # An unknown account gets the same 401 then 429 sequence, so a lockout reveals nothing.
        for _ in range(LOGIN_FAILURES.max_hits):
            response = self.api("POST", "/api/auth/login", data={"username": "nobody@example.com", "password": "x"})
            self.assertEqual(response.status_code, 401)
        self.assert_too_many(self.api("POST", "/api/auth/login", data={"username": "nobody@example.com", "password": "x"}))

    def test_signup_is_limited_per_ip(self) -> None:
        for index in range(SIGNUP.max_hits):
            response = self.api("POST", "/api/auth/signup", json={"name": "x"})
            self.assertEqual(response.status_code, 422, index)
        self.assert_too_many(self.api("POST", "/api/auth/signup", json={"name": "x"}))

    def test_practice_answers_and_uploads_are_limited_per_student(self) -> None:
        token = self.register("cadet@example.com", "9876500002")
        other = self.register("other@example.com", "9876500003")
        answer = {"question_id": str(uuid4()), "selected_option_id": str(uuid4())}
        for _ in range(PRACTICE_ANSWER.max_hits):
            self.assertNotEqual(self.api("POST", "/api/student/practice-answers", token, json=answer).status_code, 429)
        self.assert_too_many(self.api("POST", "/api/student/practice-answers", token, json=answer))
        # The budget belongs to the student, not to the shared IP address.
        self.assertNotEqual(self.api("POST", "/api/student/practice-answers", other, json=answer).status_code, 429)

        for _ in range(FILE_UPLOAD.max_hits):
            self.assertNotEqual(self.api("POST", "/api/rentals/kyc-documents", token).status_code, 429)
        self.assert_too_many(self.api("POST", "/api/rentals/kyc-documents", token))
        self.assertEqual(self.api("POST", "/api/rentals/kyc-documents", other).status_code, 422)

    def test_unauthenticated_requests_are_rejected_before_counting(self) -> None:
        for _ in range(PRACTICE_ANSWER.max_hits + 1):
            self.assertEqual(self.api("POST", "/api/student/practice-answers", json={}).status_code, 401)
        self.assertEqual(self.sql("SELECT count(*) FROM rate_limits").scalar_one(), 0)
