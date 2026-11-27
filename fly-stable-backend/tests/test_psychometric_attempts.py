from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PsychometricAttemptTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("attempt-admin@example.com", "9000000021", admin=True)
        self.student = self.register("attempt-student@example.com", "9000000022")
        self.other_student = self.register("attempt-other@example.com", "9000000023")
        self.assessment = self.ok(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.admin,
                json={
                    "title": "Mathematics",
                    "assessment_type": "mathematics",
                    "duration_minutes": 45,
                },
            ),
            201,
        )
        self.question = self.ok(
            self.api(
                "POST",
                f"/api/admin/psychometric/assessments/{self.assessment['id']}/questions",
                self.admin,
                json={
                    "prompt": "What is 2 + 2?",
                    "options": [
                        {"key": "A", "text": "4"},
                        {"key": "B", "text": "5"},
                    ],
                    "correct_option_key": "A",
                    "question_order": 0,
                },
            ),
            201,
        )
        self.ok(
            self.api(
                "PATCH",
                f"/api/admin/psychometric/assessments/{self.assessment['id']}",
                self.admin,
                json={"is_published": True},
            )
        )

    def test_attempt_answers_are_private_and_scored_on_submit(self) -> None:
        attempt = self.ok(
            self.api(
                "POST",
                "/api/psychometric/start",
                self.student,
                json={"assessment_id": self.assessment["id"]},
            ),
            201,
        )
        self.assertNotIn("correct_option_key", attempt["questions"][0])
        self.assertEqual(
            self.api(
                "GET",
                f"/api/psychometric/attempts/{attempt['id']}",
                self.other_student,
            ).status_code,
            404,
        )
        saved = self.ok(
            self.api(
                "PUT",
                f"/api/psychometric/attempts/{attempt['id']}/answers",
                self.student,
                json=[
                    {
                        "question_id": self.question["id"],
                        "selected_option_key": "A",
                    }
                ],
            )
        )
        self.assertEqual(saved[0]["selected_option_key"], "A")
        result = self.ok(
            self.api(
                "POST",
                f"/api/psychometric/attempts/{attempt['id']}/submit",
                self.student,
            )
        )
        self.assertEqual((result["status"], result["score"], result["max_score"]), ("completed", "1.00", "1.00"))

    def test_starting_again_resumes_the_unfinished_attempt(self) -> None:
        start = lambda: self.ok(  # noqa: E731
            self.api(
                "POST",
                "/api/psychometric/start",
                self.student,
                json={"assessment_id": self.assessment["id"]},
            ),
            201,
        )
        first = start()
        self.ok(
            self.api(
                "PUT",
                f"/api/psychometric/attempts/{first['id']}/answers",
                self.student,
                json=[{"question_id": self.question["id"], "selected_option_key": "B"}],
            )
        )
        resumed = start()
        self.assertEqual(resumed["id"], first["id"])
        self.assertEqual(resumed["questions"][0]["selected_option_key"], "B")
        self.ok(self.api("POST", f"/api/psychometric/attempts/{first['id']}/submit", self.student))
        self.assertNotEqual(start()["id"], first["id"])
