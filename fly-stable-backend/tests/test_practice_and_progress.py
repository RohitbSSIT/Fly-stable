from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PracticeAndProgressTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        subject = self.ok(
            self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Meteorology", "code": "MET"}),
            201,
        )
        book = self.ok(
            self.api("POST", f"/api/admin/subjects/{subject['id']}/books", self.admin, json={"name": "Book 1"}),
            201,
        )
        self.module = self.ok(
            self.api(
                "POST",
                f"/api/admin/books/{book['id']}/modules",
                self.admin,
                json={"title": "Clouds", "is_published": True, "is_free": False},
            ),
            201,
        )
        self.questions = {}
        for text, is_free in (("Free question", True), ("Paid question", False)):
            question = self.ok(
                self.api(
                    "POST",
                    "/api/questions",
                    self.admin,
                    json={
                        "module_id": self.module["id"],
                        "question_text": text,
                        "explanation": f"{text} explained",
                        "is_free": is_free,
                    },
                ),
                201,
            )
            options = {}
            for key, is_correct in (("A", False), ("B", True)):
                options[key] = self.ok(
                    self.api(
                        "POST",
                        "/api/question-options",
                        self.admin,
                        json={"question_id": question["id"], "option_text": key, "option_key": key, "is_correct": is_correct},
                    ),
                    201,
                )["id"]
            self.questions[text] = (question["id"], options)

    def answer(self, text: str, key: str):
        question_id, options = self.questions[text]
        return self.api(
            "POST",
            "/api/student/practice-answers",
            self.student,
            json={"question_id": question_id, "selected_option_id": options[key]},
        )

    def unlock_module(self) -> None:
        student_id = self.ok(self.api("GET", "/api/auth/me", self.student))["id"]
        self.ok(
            self.api(
                "POST",
                "/api/entitlements/admin",
                self.admin,
                json={"user_id": student_id, "item_type": "module", "item_id": self.module["id"], "source": "admin"},
            ),
            201,
        )

    def test_practice_is_free_and_hides_answers(self) -> None:
        # MCQ Practice is free for every student: the module is paid and the student has no plan.
        path = f"/api/student/modules/{self.module['id']}/practice-questions"
        listed = self.ok(self.api("GET", path, self.student))
        self.assertEqual([q["question_text"] for q in listed], ["Free question", "Paid question"])
        self.assertNotIn("is_correct", listed[0]["options"][0])
        self.assertNotIn("explanation", listed[0])
        self.assertEqual(self.api("GET", path).status_code, 401)

    def test_answer_feedback_and_access(self) -> None:
        wrong = self.ok(self.answer("Free question", "A"), 201)
        _, options = self.questions["Free question"]
        self.assertEqual(
            (wrong["is_correct"], wrong["correct_option_id"], wrong["explanation"]),
            (False, options["B"], "Free question explained"),
        )
        self.assertTrue(self.ok(self.answer("Free question", "B"), 201)["is_correct"])
        # No plan needed, even for a question marked paid in a paid module.
        self.assertTrue(self.ok(self.answer("Paid question", "B"), 201)["is_correct"])

        # An option from another question is rejected.
        free_id, _ = self.questions["Free question"]
        _, paid_options = self.questions["Paid question"]
        mixed = self.api(
            "POST",
            "/api/student/practice-answers",
            self.student,
            json={"question_id": free_id, "selected_option_id": paid_options["B"]},
        )
        self.assertEqual(mixed.status_code, 422)

        summary = self.ok(self.api("GET", f"/api/student/modules/{self.module['id']}/practice-summary", self.student))
        self.assertEqual(
            (summary["available_questions"], summary["attempted_questions"], summary["answers"], summary["correct_answers"]),
            (2, 2, 3, 2),
        )
        history = self.ok(self.api("GET", f"/api/student/practice-answers?module_id={self.module['id']}", self.student))
        self.assertEqual([h["is_correct"] for h in history], [True, True, False])

    def test_progress_needs_access_and_completion_sticks(self) -> None:
        path = f"/api/student/modules/{self.module['id']}/progress"
        self.assertEqual(self.api("PUT", path, self.student, json={"status": "started"}).status_code, 403)

        self.unlock_module()
        started = self.ok(self.api("PUT", path, self.student, json={"status": "started"}))
        self.assertEqual((started["status"], started["completed_at"]), ("started", None))
        completed = self.ok(self.api("PUT", path, self.student, json={"status": "completed"}))
        self.assertEqual(completed["status"], "completed")
        self.assertEqual(completed["started_at"], started["started_at"])
        reopened = self.ok(self.api("PUT", path, self.student, json={"status": "started"}))
        self.assertEqual((reopened["status"], reopened["completed_at"]), ("completed", completed["completed_at"]))

        progress = self.ok(self.api("GET", "/api/student/progress", self.student))
        self.assertEqual([p["module_id"] for p in progress], [self.module["id"]])
