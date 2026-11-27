"""MCQ Practice and Mock Exam keep separate question sets."""

from sqlalchemy.exc import DBAPIError

from tests.postgres_support import PostgresTestCase, requires_postgres

MOCK_ADMIN = "/api/admin/subject-mock-exams"


@requires_postgres
class QuestionSetTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.subject = self.ok(self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Air Navigation", "code": "NAV"}), 201)
        self.book = self.ok(self.api("POST", f"/api/admin/subjects/{self.subject['id']}/books", self.admin, json={"name": "Oxford"}), 201)
        self.module = self.ok(
            self.api("POST", f"/api/admin/books/{self.book['id']}/modules", self.admin, json={"title": "The Earth", "is_published": True}),
            201,
        )
        self.ok(
            self.api(
                "PUT",
                f"{MOCK_ADMIN}/configurations/{self.subject['id']}",
                self.admin,
                json={"per_book": False, "total_questions": 1, "duration_minutes": 30, "is_active": True},
            )
        )
        self.practice = self.practice_question("Practice: shape of the Earth?")
        self.mock = self.mock_question("Mock: shape of the Earth?")

    # ------------------------------------------------------------ helpers

    def practice_question(self, text: str) -> dict:
        question = self.ok(
            self.api("POST", "/api/questions", self.admin, json={"module_id": self.module["id"], "question_text": text}), 201
        )
        for key, correct in (("A", False), ("B", True)):
            self.ok(
                self.api(
                    "POST",
                    "/api/question-options",
                    self.admin,
                    json={"question_id": question["id"], "option_text": f"{text} {key}", "option_key": key, "is_correct": correct},
                ),
                201,
            )
        return question

    def mock_question(self, text: str) -> dict:
        body = {
            "subject_id": self.subject["id"],
            "book_id": self.book["id"],
            "module_id": self.module["id"],
            "question_text": text,
            "options": [{"option_text": f"{text} A", "is_correct": True}, {"option_text": f"{text} B"}],
        }
        return self.ok(self.api("POST", f"{MOCK_ADMIN}/questions", self.admin, json=body), 201)

    def mock_body(self, **changes) -> dict:
        body = {
            "subject_id": self.subject["id"],
            "book_id": self.book["id"],
            "module_id": self.module["id"],
            "question_text": self.mock["question_text"],
            "options": [{"option_text": o["option_text"], "is_correct": o["is_correct"]} for o in self.mock["options"]],
        }
        return {**body, **changes}

    def text_of(self, question_id: str) -> str:
        return self.sql("SELECT question_text FROM questions WHERE id = :q", q=question_id).scalar_one()

    def practice_texts(self) -> list[str]:
        listed = self.ok(self.api("GET", f"/api/student/modules/{self.module['id']}/practice-questions", self.student))
        return [q["question_text"] for q in listed]

    def mock_admin_ids(self) -> list[str]:
        return [q["id"] for q in self.ok(self.api("GET", f"{MOCK_ADMIN}/questions?subject_id={self.subject['id']}", self.admin))["items"]]

    # ------------------------------------------------------------ create and retrieve

    def test_each_create_saves_one_question_in_its_own_set(self) -> None:
        sections = self.sql("SELECT section, count(*) FROM questions GROUP BY section ORDER BY section").all()
        self.assertEqual([tuple(row) for row in sections], [("mock_exam", 1), ("practice", 1)])
        self.assertEqual(self.practice["section"], "practice")

    def test_practice_lists_only_practice_questions(self) -> None:
        self.assertEqual(self.practice_texts(), ["Practice: shape of the Earth?"])
        admin_ids = [q["id"] for q in self.ok(self.api("GET", f"/api/questions?module_id={self.module['id']}", self.admin))]
        self.assertEqual(admin_ids, [self.practice["id"]])
        summary = self.ok(self.api("GET", f"/api/student/modules/{self.module['id']}/practice-summary", self.student))
        self.assertEqual(summary["available_questions"], 1)
        # A Mock Exam question cannot be answered through MCQ Practice.
        option = self.mock["options"][0]["id"]
        answer = self.api("POST", "/api/student/practice-answers", self.student, json={"question_id": self.mock["id"], "selected_option_id": option})
        self.assertEqual(answer.status_code, 404)

    def test_mock_exam_uses_only_mock_exam_questions(self) -> None:
        self.assertEqual(self.mock_admin_ids(), [self.mock["id"]])
        self.assertEqual(self.api("GET", f"{MOCK_ADMIN}/questions/{self.practice['id']}", self.admin).status_code, 404)
        subjects = {s["subject_name"]: s for s in self.ok(self.api("GET", "/api/student/subject-mock-exams/subjects", self.student))}
        self.assertEqual(subjects["Air Navigation"]["available_questions"], 1)
        # Every paper draws the Mock Exam question, never the practice one.
        for _ in range(3):
            attempt = self.ok(self.api("POST", "/api/student/subject-mock-exams/attempts", self.student, json={"subject_id": self.subject["id"]}), 201)
            paper = self.ok(self.api("GET", f"/api/student/subject-mock-exams/attempts/{attempt['id']}/questions", self.student))
            self.assertEqual([q["question_id"] for q in paper], [self.mock["id"]])
            self.ok(self.api("POST", f"/api/student/subject-mock-exams/attempts/{attempt['id']}/submit", self.student, json={"answers": []}))

    # ------------------------------------------------------------ edit and delete

    def test_editing_one_set_leaves_the_other_unchanged(self) -> None:
        self.ok(self.api("PATCH", f"/api/questions/{self.practice['id']}", self.admin, json={"question_text": "Practice edited"}))
        self.assertEqual(self.text_of(self.mock["id"]), "Mock: shape of the Earth?")
        self.ok(self.api("PUT", f"{MOCK_ADMIN}/questions/{self.mock['id']}", self.admin, json=self.mock_body(question_text="Mock edited")))
        self.assertEqual(self.text_of(self.practice["id"]), "Practice edited")

        # Neither admin API can change or delete a question of the other set.
        self.assertEqual(self.api("PATCH", f"/api/questions/{self.mock['id']}", self.admin, json={"question_text": "x"}).status_code, 404)
        self.assertEqual(self.api("DELETE", f"/api/questions/{self.mock['id']}", self.admin).status_code, 404)
        self.assertEqual(
            self.api("PUT", f"{MOCK_ADMIN}/questions/{self.practice['id']}", self.admin, json=self.mock_body()).status_code, 404
        )
        self.assertEqual(self.api("DELETE", f"{MOCK_ADMIN}/questions/{self.practice['id']}", self.admin).status_code, 404)
        self.assertEqual((self.text_of(self.practice["id"]), self.text_of(self.mock["id"])), ("Practice edited", "Mock edited"))

    def test_practice_option_endpoints_cannot_touch_mock_exam_options(self) -> None:
        option = self.mock["options"][0]["id"]
        self.assertEqual(self.api("GET", f"/api/question-options?question_id={self.mock['id']}", self.admin).status_code, 404)
        self.assertEqual(self.api("PATCH", f"/api/question-options/{option}", self.admin, json={"option_text": "x"}).status_code, 404)
        self.assertEqual(self.api("DELETE", f"/api/question-options/{option}", self.admin).status_code, 404)
        add = {"question_id": self.mock["id"], "option_text": "C", "option_key": "C", "is_correct": False}
        self.assertEqual(self.api("POST", "/api/question-options", self.admin, json=add).status_code, 404)
        self.assertEqual(self.sql("SELECT count(*) FROM question_options WHERE question_id = :q", q=self.mock["id"]).scalar_one(), 2)

    def test_deleting_one_set_leaves_the_other(self) -> None:
        self.assertEqual(self.api("DELETE", f"/api/questions/{self.practice['id']}", self.admin).status_code, 204)
        self.assertEqual(self.mock_admin_ids(), [self.mock["id"]])
        replacement = self.practice_question("Practice again?")
        self.assertEqual(self.ok(self.api("DELETE", f"{MOCK_ADMIN}/questions/{self.mock['id']}", self.admin))["result"], "deleted")
        self.assertEqual(self.practice_texts(), ["Practice again?"])
        self.assertEqual(self.mock_admin_ids(), [])
        self.assertEqual(self.sql("SELECT section FROM questions").scalars().all(), ["practice"])
        self.assertTrue(replacement["id"])

    def test_database_keeps_sections_valid(self) -> None:
        with self.assertRaisesRegex(DBAPIError, "ck_questions_section"):
            self.sql("UPDATE questions SET section = 'other' WHERE id = :q", q=self.mock["id"])
        # A practice question always has a book; its chapter is optional (Library: book-level questions).
        with self.assertRaisesRegex(DBAPIError, "ck_questions_practice_needs_book"):
            self.sql("UPDATE questions SET module_id = NULL, book_id = NULL WHERE id = :q", q=self.practice["id"])
        self.sql("UPDATE questions SET module_id = NULL WHERE id = :q", q=self.practice["id"])
