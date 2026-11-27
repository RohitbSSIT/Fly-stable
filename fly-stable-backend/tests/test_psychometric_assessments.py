from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PsychometricAssessmentTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("psych-admin@example.com", "9000000011", admin=True)
        self.student = self.register("psych-student@example.com", "9000000012")

    def test_admin_manages_assessments_and_students_see_published_only(self) -> None:
        draft = self.ok(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.admin,
                json={
                    "title": "Draft aptitude",
                    "assessment_type": "physics",
                    "duration_minutes": 30,
                },
            ),
            201,
        )
        self.assertEqual(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.student,
                json={
                    "title": "Not allowed",
                    "assessment_type": "physics",
                    "duration_minutes": 30,
                },
            ).status_code,
            403,
        )
        self.assertEqual(
            self.api(
                "PATCH",
                f"/api/admin/psychometric/assessments/{draft['id']}",
                self.admin,
                json={"is_published": True},
            ).status_code,
            409,
        )
        question = self.ok(
            self.api(
                "POST",
                f"/api/admin/psychometric/assessments/{draft['id']}/questions",
                self.admin,
                json={
                    "question_text": "What is 2 + 2?",
                    "options": [
                        {"option_text": "4", "is_correct": True},
                        {"option_text": "5", "is_correct": False},
                    ],
                },
            ),
            201,
        )
        self.assertEqual(question["correct_option_key"], "A")
        self.ok(
            self.api(
                "PUT",
                f"/api/admin/psychometric/assessments/{draft['id']}",
                self.admin,
                json={"is_published": True},
            )
        )
        student_assessments = self.ok(
            self.api("GET", "/api/psychometric/assessments", self.student)
        )
        self.assertEqual([assessment["id"] for assessment in student_assessments], [draft["id"]])

    def test_admin_can_delete_a_draft_question_and_assessment(self) -> None:
        draft = self.ok(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.admin,
                json={
                    "title": "Draft to delete",
                    "assessment_type": "physics",
                    "duration_minutes": 30,
                },
            ),
            201,
        )
        question = self.ok(
            self.api(
                "POST",
                f"/api/admin/psychometric/assessments/{draft['id']}/questions",
                self.admin,
                json={
                    "prompt": "What is 2 + 2?",
                    "options": [
                        {"text": "4", "is_correct": True},
                        {"text": "5", "is_correct": False},
                    ],
                },
            ),
            201,
        )

        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{draft['id']}/questions/{question['id']}",
                self.admin,
            ).status_code,
            204,
        )
        self.assertEqual(
            self.ok(
                self.api(
                    "GET",
                    f"/api/admin/psychometric/assessments/{draft['id']}/questions",
                    self.admin,
                )
            ),
            [],
        )
        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{draft['id']}",
                self.admin,
            ).status_code,
            204,
        )
        self.assertEqual(
            self.ok(
                self.api("GET", "/api/admin/psychometric/assessments", self.admin)
            ),
            [],
        )

    def test_delete_is_blocked_for_published_assessments_and_existing_attempts(self) -> None:
        assessment = self.ok(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.admin,
                json={
                    "title": "Protected assessment",
                    "assessment_type": "physics",
                    "duration_minutes": 30,
                },
            ),
            201,
        )
        question = self.ok(
            self.api(
                "POST",
                f"/api/admin/psychometric/assessments/{assessment['id']}/questions",
                self.admin,
                json={
                    "prompt": "What is 2 + 2?",
                    "options": [
                        {"text": "4", "is_correct": True},
                        {"text": "5", "is_correct": False},
                    ],
                },
            ),
            201,
        )
        self.ok(
            self.api(
                "PATCH",
                f"/api/admin/psychometric/assessments/{assessment['id']}",
                self.admin,
                json={"is_published": True},
            )
        )
        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{assessment['id']}/questions/{question['id']}",
                self.admin,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{assessment['id']}",
                self.admin,
            ).status_code,
            409,
        )

        self.ok(
            self.api(
                "POST",
                "/api/psychometric/start",
                self.student,
                json={"assessment_id": assessment["id"]},
            ),
            201,
        )
        self.ok(
            self.api(
                "PATCH",
                f"/api/admin/psychometric/assessments/{assessment['id']}",
                self.admin,
                json={"is_published": False},
            )
        )
        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{assessment['id']}/questions/{question['id']}",
                self.admin,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.api(
                "DELETE",
                f"/api/admin/psychometric/assessments/{assessment['id']}",
                self.admin,
            ).status_code,
            409,
        )
