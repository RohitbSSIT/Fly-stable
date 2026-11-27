from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class MockExamFlowTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        subject = self.ok(
            self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Navigation", "code": "NAV"}),
            201,
        )
        book = self.ok(
            self.api("POST", f"/api/admin/subjects/{subject['id']}/books", self.admin, json={"name": "Book 1"}),
            201,
        )
        module = self.ok(
            self.api("POST", f"/api/admin/books/{book['id']}/modules", self.admin, json={"title": "Charts"}),
            201,
        )
        self.free_exam = self.create_exam(subject["id"], "Free paper", is_free=True)
        self.paid_exam = self.create_exam(subject["id"], "Paid paper", is_free=False)
        self.draft_exam = self.create_exam(subject["id"], "Draft", is_free=True, is_published=False)

        # Two questions, each with a correct option "A" and a wrong option "B".
        self.correct, self.wrong = {}, {}
        for order, text in enumerate(("What is 1 in 60?", "What is TAS?")):
            question = self.ok(
                self.api(
                    "POST",
                    "/api/questions",
                    self.admin,
                    json={"module_id": module["id"], "question_text": text, "explanation": f"Because {order}"},
                ),
                201,
            )
            qid = question["id"]
            for key, is_correct in (("A", True), ("B", False)):
                option = self.ok(
                    self.api(
                        "POST",
                        "/api/question-options",
                        self.admin,
                        json={"question_id": qid, "option_text": key, "option_key": key, "is_correct": is_correct},
                    ),
                    201,
                )
                (self.correct if is_correct else self.wrong)[qid] = option["id"]
            for exam in (self.free_exam, self.paid_exam, self.draft_exam):
                self.ok(
                    self.api(
                        "POST",
                        "/api/mock-exam-questions",
                        self.admin,
                        json={"exam_id": exam["id"], "question_id": qid, "question_order": order},
                    ),
                    201,
                )
        self.question_ids = list(self.correct)

    def create_exam(self, subject_id: str, title: str, *, is_free: bool, is_published: bool = True) -> dict:
        return self.ok(
            self.api(
                "POST",
                "/api/mock-exams",
                self.admin,
                json={
                    "subject_id": subject_id,
                    "title": title,
                    "duration_minutes": 60,
                    "total_questions": 2,
                    "passing_percentage": "50",
                    "is_free": is_free,
                    "is_published": is_published,
                },
            ),
            201,
        )

    def start(self, exam: dict):
        return self.api("POST", "/api/student/exam-attempts/", self.student, json={"exam_id": exam["id"]})

    def expire(self, attempt: dict) -> None:
        self.sql(
            "UPDATE exam_attempts SET started_at = now() - interval '2 hours', "
            "expires_at = now() - interval '1 hour' WHERE id = :id",
            id=attempt["id"],
        )

    # ------------------------------------------------------------ tests

    def test_students_see_only_published_exams(self) -> None:
        titles = sorted(e["title"] for e in self.ok(self.api("GET", "/api/student/mock-exams", self.student)))
        self.assertEqual(titles, ["Free paper", "Paid paper"])
        self.assertEqual(
            self.api("GET", f"/api/student/mock-exams/{self.draft_exam['id']}", self.student).status_code, 404
        )
        self.assertEqual(self.start(self.draft_exam).status_code, 404)
        # Admin endpoints stay closed to students.
        self.assertEqual(self.api("GET", "/api/mock-exams", self.student).status_code, 403)

    def test_paid_exam_needs_access(self) -> None:
        self.assertEqual(self.start(self.paid_exam).status_code, 403)
        student_id = self.ok(self.api("GET", "/api/auth/me", self.student))["id"]
        self.ok(
            self.api(
                "POST",
                "/api/entitlements/admin",
                self.admin,
                json={"user_id": student_id, "item_type": "mock_exam", "item_id": self.paid_exam["id"], "source": "admin"},
            ),
            201,
        )
        self.ok(self.start(self.paid_exam), 201)

    def test_paper_hides_answers_until_submitted_and_scores(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        self.assertEqual(self.ok(self.start(self.free_exam), 201)["id"], attempt["id"])  # resumes

        paper = self.ok(self.api("GET", f"/api/student/exam-attempts/{attempt['id']}/questions", self.student))
        self.assertEqual([q["question_id"] for q in paper], self.question_ids)
        for question in paper:
            self.assertIsNone(question["correct_option_id"])
            self.assertIsNone(question["explanation"])
            self.assertNotIn("is_correct", question["options"][0])

        first, second = self.question_ids
        self.ok(
            self.api(
                "PUT",
                f"/api/student/exam-attempts/{attempt['id']}/answers",
                self.student,
                json=[{"question_id": first, "selected_option_id": self.correct[first]}],
            )
        )
        result = self.ok(
            self.api(
                "POST",
                f"/api/student/exam-attempts/{attempt['id']}/submit",
                self.student,
                json={"answers": {second: self.wrong[second]}},
            )
        )
        self.assertEqual((result["status"], result["score"], result["is_passed"]), ("completed", 1, True))
        self.assertEqual(result["percentage"], "50.00")

        review = self.ok(self.api("GET", f"/api/student/exam-attempts/{attempt['id']}/questions", self.student))
        self.assertEqual(review[0]["correct_option_id"], self.correct[first])
        self.assertEqual([q["is_correct"] for q in review], [True, False])
        self.assertEqual(review[1]["explanation"], "Because 1")

        # A new attempt can start once the previous one is completed.
        self.assertNotEqual(self.ok(self.start(self.free_exam), 201)["id"], attempt["id"])

    def test_deadline_is_enforced(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        first, second = self.question_ids
        self.ok(
            self.api(
                "PUT",
                f"/api/student/exam-attempts/{attempt['id']}/answers",
                self.student,
                json=[{"question_id": first, "selected_option_id": self.correct[first]}],
            )
        )
        self.expire(attempt)

        late_save = self.api(
            "PUT",
            f"/api/student/exam-attempts/{attempt['id']}/answers",
            self.student,
            json=[{"question_id": second, "selected_option_id": self.correct[second]}],
        )
        self.assertEqual(late_save.status_code, 409)
        closed = self.ok(self.api("GET", f"/api/student/exam-attempts/{attempt['id']}", self.student))
        self.assertEqual((closed["status"], closed["score"]), ("completed", 1))

    def test_late_submit_scores_only_saved_answers(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        self.expire(attempt)
        first, second = self.question_ids
        result = self.ok(
            self.api(
                "POST",
                f"/api/student/exam-attempts/{attempt['id']}/submit",
                self.student,
                json={"answers": {first: self.correct[first], second: self.correct[second]}},
            )
        )
        self.assertEqual((result["status"], result["score"], result["is_passed"]), ("completed", 0, False))

    def test_expired_attempt_is_closed_when_restarting(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        self.expire(attempt)
        fresh = self.ok(self.start(self.free_exam), 201)
        self.assertNotEqual(fresh["id"], attempt["id"])
        statuses = self.sql("SELECT status FROM exam_attempts ORDER BY started_at").scalars().all()
        self.assertEqual(statuses, ["completed", "in_progress"])

    def test_expired_attempt_shows_as_completed_in_lists_and_analytics(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        first = self.question_ids[0]
        self.ok(
            self.api(
                "PUT",
                f"/api/student/exam-attempts/{attempt['id']}/answers",
                self.student,
                json=[{"question_id": first, "selected_option_id": self.correct[first]}],
            )
        )
        self.expire(attempt)

        listed = self.ok(self.api("GET", "/api/student/exam-attempts", self.student))
        self.assertEqual([(item["status"], item["score"]) for item in listed], [("completed", 1)])
        performance = self.ok(self.api("GET", "/api/student/performance", self.student))
        self.assertEqual(len(performance["exams"]), 1)

    def test_other_students_cannot_read_an_attempt(self) -> None:
        attempt = self.ok(self.start(self.free_exam), 201)
        other = self.register("other@example.com", "9000000003")
        response = self.api("GET", f"/api/student/exam-attempts/{attempt['id']}/questions", other)
        self.assertEqual(response.status_code, 404)
