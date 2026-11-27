"""Library: direct book content, optional parts/chapters, and book-level MCQ Practice questions."""

from uuid import uuid4

from sqlalchemy.exc import DBAPIError

from tests.postgres_support import PostgresTestCase, requires_postgres

QUESTIONS = "/api/questions"


@requires_postgres
class LibraryBookContentTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("library-admin@example.com", "9000000061", admin=True)
        self.student = self.register("library-student@example.com", "9000000062")
        self.student_id = self.ok(self.api("GET", "/api/auth/me", self.student))["id"]
        self.subject = self.ok(self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Technical Specific", "code": "TS"}), 201)
        self.other_subject = self.ok(self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Meteorology", "code": "MET"}), 201)
        self.book = self.book_in(self.subject, "Book 1")
        self.book2 = self.book_in(self.subject, "Book 2")
        self.other_book = self.book_in(self.other_subject, "Met Book")

    # ------------------------------------------------------------ helpers

    def book_in(self, subject: dict, name: str) -> dict:
        return self.ok(self.api("POST", f"/api/admin/subjects/{subject['id']}/books", self.admin, json={"name": name}), 201)

    def chapter(self, book: dict, title: str, part_id: str | None = None):
        return self.api("POST", f"/api/admin/books/{book['id']}/modules", self.admin,
                        json={"title": title, "part_id": part_id, "is_published": True, "is_free": True})

    def block(self, book: dict, text: str, published: bool = True) -> dict:
        return self.ok(self.api("POST", f"/api/admin/books/{book['id']}/content-blocks", self.admin,
                                json={"content_type": "text", "content_text": text, "is_published": published}), 201)

    def question(self, expect: int = 201, **scope):
        response = self.api("POST", QUESTIONS, self.admin, json={"question_text": f"Question {uuid4().hex[:6]}?", **scope})
        return self.ok(response, expect)

    def option(self, question: dict, key: str, correct: bool) -> dict:
        return self.ok(self.api("POST", "/api/question-options", self.admin, json={
            "question_id": question["id"], "option_text": f"Answer {key}", "option_key": key, "is_correct": correct,
        }), 201)

    def curriculum_book(self, book: dict) -> dict:
        subjects = self.ok(self.api("GET", "/api/curriculum"))
        return next(b for s in subjects for b in s["books"] if b["id"] == book["id"])

    def entitle(self, book: dict) -> None:
        self.ok(self.api("POST", "/api/entitlements/admin", self.admin, json={
            "user_id": self.student_id, "item_type": "book", "item_id": book["id"], "source": "admin",
        }), 201)

    # ------------------------------------------------------------ direct book content

    def test_direct_book_content_needs_no_part_or_chapter(self) -> None:
        first = self.block(self.book, "Direct lesson one")
        self.block(self.book, "Draft lesson", published=False)
        self.block(self.book2, "Other book lesson")
        self.assertEqual((first["book_id"], first["module_id"]), (self.book["id"], None))
        listed = self.curriculum_book(self.book)
        self.assertTrue(listed["has_direct_content"])
        self.assertEqual((listed["parts"], listed["modules"]), ([], []))
        self.assertFalse(self.curriculum_book(self.other_book)["has_direct_content"])
        # Paid content: signed out 401, no plan 403, an entitlement to the book opens it.
        path = f"/api/books/{self.book['id']}/content-blocks"
        self.assertEqual(self.api("GET", path).status_code, 401)
        self.assertEqual(self.api("GET", path, self.student).status_code, 403)
        self.entitle(self.book)
        texts = [b["content_text"] for b in self.ok(self.api("GET", path, self.student))]
        self.assertEqual(texts, ["Direct lesson one"])  # published only, this book only
        self.assertEqual(self.ok(self.api("GET", f"/api/content-blocks/{first['id']}", self.student))["content_text"], "Direct lesson one")
        # The admin sees drafts too.
        self.assertEqual(len(self.ok(self.api("GET", f"/api/admin/books/{self.book['id']}/content-blocks", self.admin))), 2)

    def test_free_book_content_is_open_and_changing_it_to_paid_is_enforced(self) -> None:
        self.ok(self.api("PUT", f"/api/admin/books/{self.book['id']}", self.admin, json={"is_free": True}))
        self.block(self.book, "Free direct lesson")
        path = f"/api/books/{self.book['id']}/content-blocks"
        self.assertEqual(len(self.ok(self.api("GET", path))), 1)
        self.assertTrue(self.curriculum_book(self.book)["is_free"])

        self.ok(self.api("PUT", f"/api/admin/books/{self.book['id']}", self.admin, json={"is_free": False}))
        self.assertEqual(self.api("GET", path).status_code, 401)
        self.assertEqual(self.api("GET", path, self.student).status_code, 403)
        self.assertFalse(self.curriculum_book(self.book)["is_free"])
        self.entitle(self.book)
        self.assertEqual(len(self.ok(self.api("GET", path, self.student))), 1)

    def test_editing_direct_content_keeps_its_book(self) -> None:
        block = self.block(self.book, "Before")
        edited = self.ok(self.api("PATCH", f"/api/admin/content-blocks/{block['id']}", self.admin, json={"content_text": "After", "title": "Intro"}))
        self.assertEqual((edited["book_id"], edited["module_id"], edited["content_text"]), (self.book["id"], None, "After"))

    def test_inactive_books_and_unknown_books_hide_their_content(self) -> None:
        self.block(self.book, "Hidden later")
        self.entitle(self.book)
        self.ok(self.api("DELETE", f"/api/admin/books/{self.book['id']}", self.admin))
        self.assertEqual(self.api("GET", f"/api/books/{self.book['id']}/content-blocks", self.student).status_code, 404)
        self.assertEqual(self.api("POST", f"/api/admin/books/{uuid4()}/content-blocks", self.admin,
                                  json={"content_type": "text", "content_text": "x"}).status_code, 404)
        self.assertEqual(self.api("POST", f"/api/admin/books/{self.book2['id']}/content-blocks", self.student,
                                  json={"content_type": "text", "content_text": "x"}).status_code, 403)

    def test_content_has_exactly_one_parent(self) -> None:
        with self.assertRaisesRegex(DBAPIError, "ck_content_blocks_one_parent"):
            self.sql("INSERT INTO module_content_blocks (id, content_type, display_order, is_published, created_at, updated_at) "
                     "VALUES (gen_random_uuid(), 'text', 0, true, now(), now())")
        chapter = self.ok(self.chapter(self.book, "Chapter 1"), 201)
        with self.assertRaisesRegex(DBAPIError, "ck_content_blocks_one_parent"):
            self.sql("INSERT INTO module_content_blocks (id, module_id, book_id, content_type, display_order, is_published, created_at, updated_at) "
                     "VALUES (gen_random_uuid(), :module, :book, 'text', 0, true, now(), now())", module=chapter["id"], book=self.book["id"])

    def test_chapters_with_or_without_parts_and_no_cross_book_parts(self) -> None:
        loose = self.ok(self.chapter(self.book, "Chapter without part"), 201)
        part = self.ok(self.api("POST", f"/api/admin/books/{self.book['id']}/parts", self.admin, json={"title": "Part I"}), 201)
        grouped = self.ok(self.chapter(self.book, "Chapter in Part I", part["id"]), 201)
        self.assertIsNone(loose["part_id"])
        self.assertEqual(grouped["part_id"], part["id"])
        # A part of Book 1 cannot hold a chapter of Book 2.
        self.assertIn(self.chapter(self.book2, "Wrong part", part["id"]).status_code, (400, 409, 422))
        listed = self.curriculum_book(self.book)
        self.assertEqual({m["title"]: m["part_id"] for m in listed["modules"]},
                         {"Chapter without part": None, "Chapter in Part I": part["id"]})
        self.assertFalse(listed["has_direct_content"])

    # ------------------------------------------------------------ MCQ Practice: optional chapter

    def test_questions_with_a_book_only_or_with_a_chapter_of_that_book(self) -> None:
        chapter = self.ok(self.chapter(self.book, "Chapter 1"), 201)
        foreign = self.ok(self.chapter(self.book2, "Chapter of Book 2"), 201)
        direct = self.question(book_id=self.book["id"])
        self.assertEqual((direct["subject_id"], direct["book_id"], direct["module_id"]),
                         (self.subject["id"], self.book["id"], None))
        in_chapter = self.question(book_id=self.book["id"], module_id=chapter["id"])
        self.assertEqual((in_chapter["book_id"], in_chapter["module_id"]), (self.book["id"], chapter["id"]))
        legacy = self.question(module_id=chapter["id"])  # a chapter alone still works (its book is used)
        self.assertEqual(legacy["book_id"], self.book["id"])
        self.assertEqual(self.question(422, book_id=self.book["id"], module_id=foreign["id"])["detail"],
                         "The selected chapter does not belong to the selected book.")
        self.question(422)  # neither a book nor a chapter
        self.question(400, book_id=str(uuid4()))
        self.assertEqual(self.api("POST", QUESTIONS, self.student, json={"book_id": self.book["id"], "question_text": "x"}).status_code, 403)

    def test_editing_keeps_relationships_unless_changed(self) -> None:
        chapter = self.ok(self.chapter(self.book, "Chapter 1"), 201)
        foreign = self.ok(self.chapter(self.book2, "Chapter of Book 2"), 201)
        question = self.question(book_id=self.book["id"], module_id=chapter["id"])
        path = f"{QUESTIONS}/{question['id']}"
        kept = self.ok(self.api("PATCH", path, self.admin, json={"question_text": "Reworded?"}))
        self.assertEqual((kept["book_id"], kept["module_id"]), (self.book["id"], chapter["id"]))
        to_book = self.ok(self.api("PATCH", path, self.admin, json={"module_id": None}))
        self.assertEqual((to_book["book_id"], to_book["module_id"]), (self.book["id"], None))
        edited = self.ok(self.api("PATCH", path, self.admin, json={"difficulty": "hard"}))
        self.assertEqual((edited["book_id"], edited["module_id"], edited["difficulty"]), (self.book["id"], None, "hard"))
        rejected = self.api("PATCH", path, self.admin, json={"module_id": foreign["id"], "book_id": self.book["id"]})
        self.assertEqual(rejected.status_code, 422)
        moved = self.ok(self.api("PATCH", path, self.admin, json={"book_id": self.other_book["id"]}))
        self.assertEqual((moved["subject_id"], moved["book_id"], moved["module_id"]), (self.other_subject["id"], self.other_book["id"], None))
        self.assertEqual(self.api("PATCH", path, self.admin, json={"book_id": None}).status_code, 422)
        back = self.ok(self.api("PATCH", path, self.admin, json={"module_id": chapter["id"]}))
        self.assertEqual((back["subject_id"], back["book_id"], back["module_id"]), (self.subject["id"], self.book["id"], chapter["id"]))

    def test_retrieval_keeps_books_chapters_and_subjects_apart(self) -> None:
        chapter = self.ok(self.chapter(self.book, "Chapter 1"), 201)
        direct = self.question(book_id=self.book["id"])
        in_chapter = self.question(book_id=self.book["id"], module_id=chapter["id"])
        other_book = self.question(book_id=self.book2["id"])
        other_subject = self.question(book_id=self.other_book["id"])
        hidden = self.question(book_id=self.book["id"])
        self.ok(self.api("PATCH", f"{QUESTIONS}/{hidden['id']}", self.admin, json={"is_active": False}))
        ids = lambda rows: {row["id"] for row in rows}
        # Admin
        self.assertEqual(ids(self.ok(self.api("GET", f"{QUESTIONS}?book_id={self.book['id']}&without_chapter=true", self.admin))),
                         {direct["id"], hidden["id"]})
        self.assertEqual(ids(self.ok(self.api("GET", f"{QUESTIONS}?book_id={self.book['id']}", self.admin))),
                         {direct["id"], in_chapter["id"], hidden["id"]})
        self.assertEqual(ids(self.ok(self.api("GET", f"{QUESTIONS}?module_id={chapter['id']}", self.admin))), {in_chapter["id"]})
        # Student
        book_questions = self.ok(self.api("GET", f"/api/student/books/{self.book['id']}/practice-questions", self.student))
        self.assertEqual(ids(book_questions), {direct["id"]})  # active, this book, no chapter
        chapter_questions = self.ok(self.api("GET", f"/api/student/modules/{chapter['id']}/practice-questions", self.student))
        self.assertEqual(ids(chapter_questions), {in_chapter["id"]})
        self.assertEqual(ids(self.ok(self.api("GET", f"/api/student/books/{self.book2['id']}/practice-questions", self.student))), {other_book["id"]})
        self.assertNotIn(other_subject["id"], ids(book_questions) | ids(chapter_questions))
        self.assertEqual(self.curriculum_book(self.book)["direct_practice_questions"], 1)
        self.assertEqual(self.api("GET", f"/api/student/books/{uuid4()}/practice-questions", self.student).status_code, 404)

    def test_book_level_questions_are_answered_like_chapter_questions(self) -> None:
        question = self.question(book_id=self.book["id"])
        right = self.option(question, "A", True)
        wrong = self.option(question, "B", False)
        feedback = self.ok(self.api("POST", "/api/student/practice-answers", self.student,
                                    json={"question_id": question["id"], "selected_option_id": wrong["id"]}), 201)
        self.assertEqual((feedback["is_correct"], feedback["correct_option_id"]), (False, right["id"]))
        self.ok(self.api("DELETE", f"/api/admin/books/{self.book['id']}", self.admin))  # inactive book: no answers
        self.assertEqual(self.api("POST", "/api/student/practice-answers", self.student,
                                  json={"question_id": question["id"], "selected_option_id": right["id"]}).status_code, 404)

    def test_book_level_practice_questions_stay_out_of_mock_exams(self) -> None:
        for _ in range(3):
            self.question(book_id=self.book["id"])
        bank = self.ok(self.api("GET", f"/api/admin/subject-mock-exams/questions?subject_id={self.subject['id']}&book_id={self.book['id']}", self.admin))
        self.assertEqual(bank["total"], 0)  # the Mock Exam bank is a separate set
        self.assertEqual(self.sql("SELECT count(*) FROM questions WHERE section = 'mock_exam'").scalar_one(), 0)
        self.assertEqual(len(self.ok(self.api("GET", f"{QUESTIONS}?book_id={self.book['id']}", self.admin))), 3)
