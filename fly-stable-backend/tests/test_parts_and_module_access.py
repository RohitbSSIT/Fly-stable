"""Subject -> Book -> optional Part -> Module, and per-module Free/Paid access."""

from sqlalchemy.exc import DBAPIError

from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PartsAndModuleAccessTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.subject = self.ok(self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Technical", "code": "TECH"}), 201)
        self.book = self.book_named("A320")
        self.other_book = self.book_named("ATR 72")

    # ------------------------------------------------------------ helpers

    def book_named(self, name: str) -> dict:
        return self.ok(self.api("POST", f"/api/admin/subjects/{self.subject['id']}/books", self.admin, json={"name": name}), 201)

    def part(self, book: dict, title: str, order: int = 0) -> dict:
        return self.ok(
            self.api("POST", f"/api/admin/books/{book['id']}/parts", self.admin, json={"title": title, "display_order": order}), 201
        )

    def module(self, book: dict, title: str, *, is_free: bool = False, part: dict | None = None, order: int = 0) -> dict:
        body = {"title": title, "is_published": True, "is_free": is_free, "display_order": order}
        if part is not None:
            body["part_id"] = part["id"]
        return self.ok(self.api("POST", f"/api/admin/books/{book['id']}/modules", self.admin, json=body), 201)

    def curriculum_book(self, name: str) -> dict:
        subject = next(s for s in self.ok(self.api("GET", "/api/curriculum")) if s["id"] == self.subject["id"])
        return next(b for b in subject["books"] if b["name"] == name)

    def content_status(self, module: dict, token: str | None) -> int:
        return self.api("GET", f"/api/modules/{module['id']}/content-blocks", token).status_code

    def student_id(self) -> str:
        return self.ok(self.api("GET", "/api/auth/me", self.student))["id"]

    def grant(self, item_type: str, item_id: str) -> None:
        self.ok(
            self.api(
                "POST",
                "/api/entitlements/admin",
                self.admin,
                json={"user_id": self.student_id(), "item_type": item_type, "item_id": item_id, "source": "admin"},
            ),
            201,
        )

    def question(self, module: dict, text: str, *, is_free: bool = False) -> tuple[str, dict[str, str]]:
        question = self.ok(
            self.api(
                "POST",
                "/api/questions",
                self.admin,
                json={"module_id": module["id"], "question_text": text, "explanation": f"{text} explained", "is_free": is_free},
            ),
            201,
        )
        options = {}
        for key, correct in (("A", False), ("B", True)):
            options[key] = self.ok(
                self.api(
                    "POST",
                    "/api/question-options",
                    self.admin,
                    json={"question_id": question["id"], "option_text": key, "option_key": key, "is_correct": correct},
                ),
                201,
            )["id"]
        return question["id"], options

    # ------------------------------------------------------------ parts

    def test_admin_adds_edits_lists_and_removes_parts(self) -> None:
        second = self.part(self.book, "Part B", 2)
        first = self.part(self.book, "Part A", 1)
        listed = self.ok(self.api("GET", f"/api/admin/books/{self.book['id']}/parts", self.admin))
        self.assertEqual([p["title"] for p in listed], ["Part A", "Part B"])

        renamed = self.ok(self.api("PUT", f"/api/admin/parts/{second['id']}", self.admin, json={"title": "  Systems  "}))
        self.assertEqual(renamed["title"], "Systems")
        self.assertEqual(self.api("PUT", f"/api/admin/parts/{second['id']}", self.admin, json={}).status_code, 400)
        self.assertEqual(self.api("POST", f"/api/admin/books/{self.book['id']}/parts", self.admin, json={"title": "   "}).status_code, 422)

        kept = self.module(self.book, "Hydraulics", part=first)
        removed = self.ok(self.api("DELETE", f"/api/admin/parts/{first['id']}", self.admin))
        self.assertEqual(removed["modules_moved_to_book"], 1)
        # The module is kept and now sits directly under the book.
        module = self.ok(self.api("GET", f"/api/admin/modules/{kept['id']}", self.admin))
        self.assertIsNone(module["part_id"])
        self.assertEqual(self.api("DELETE", f"/api/admin/parts/{first['id']}", self.admin).status_code, 404)

    def test_only_admins_manage_parts(self) -> None:
        part = self.part(self.book, "Part A")
        path = f"/api/admin/books/{self.book['id']}/parts"
        self.assertEqual(self.api("GET", path).status_code, 401)
        self.assertEqual(self.api("GET", path, self.student).status_code, 403)
        self.assertEqual(self.api("POST", path, self.student, json={"title": "X"}).status_code, 403)
        self.assertEqual(self.api("PUT", f"/api/admin/parts/{part['id']}", self.student, json={"title": "X"}).status_code, 403)
        self.assertEqual(self.api("DELETE", f"/api/admin/parts/{part['id']}", self.student).status_code, 403)

    def test_a_module_cannot_join_a_part_of_another_book(self) -> None:
        foreign = self.part(self.other_book, "ATR part")
        body = {"title": "Wrong", "is_published": True, "part_id": foreign["id"]}
        response = self.api("POST", f"/api/admin/books/{self.book['id']}/modules", self.admin, json=body)
        self.assertEqual(response.status_code, 400)
        self.assertIn("does not belong to this book", response.json()["detail"])

        module = self.module(self.book, "Hydraulics")
        moved = self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"part_id": foreign["id"]})
        self.assertEqual(moved.status_code, 400)
        # The database enforces the same rule.
        with self.assertRaisesRegex(DBAPIError, "fk_modules_part_in_book"):
            self.sql("UPDATE modules SET part_id = :p WHERE id = :m", p=foreign["id"], m=module["id"])

    def test_curriculum_groups_modules_by_part_and_keeps_bookwide_modules(self) -> None:
        systems = self.part(self.book, "Systems", 1)
        self.part(self.book, "Empty part", 2)
        self.module(self.book, "Hydraulics", part=systems, order=1)
        self.module(self.book, "Introduction", order=0)
        module = self.module(self.book, "Electrics", order=2)
        self.ok(self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"part_id": systems["id"]}))

        book = self.curriculum_book("A320")
        self.assertEqual([p["title"] for p in book["parts"]], ["Systems", "Empty part"])
        grouped = {m["title"]: m["part_id"] for m in book["modules"]}
        self.assertEqual(grouped, {"Introduction": None, "Hydraulics": systems["id"], "Electrics": systems["id"]})

        # A book without parts lists its modules directly.
        self.module(self.other_book, "Engines")
        atr = self.curriculum_book("ATR 72")
        self.assertEqual((atr["parts"], [m["part_id"] for m in atr["modules"]]), ([], [None]))

        # Moving a module back under the book.
        self.ok(self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"part_id": None}))
        self.assertIsNone(next(m for m in self.curriculum_book("A320")["modules"] if m["title"] == "Electrics")["part_id"])

    # ------------------------------------------------------------ Free / Paid

    def test_free_flag_is_saved_and_read_back(self) -> None:
        module = self.module(self.book, "Hydraulics", is_free=True)
        self.assertTrue(module["is_free"])
        self.assertTrue(self.ok(self.api("GET", f"/api/admin/modules/{module['id']}", self.admin))["is_free"])
        self.ok(self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"is_free": False}))
        self.assertFalse(self.ok(self.api("GET", f"/api/admin/modules/{module['id']}", self.admin))["is_free"])
        # Other edits leave the flag alone.
        self.ok(self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"is_free": True}))
        self.ok(self.api("PUT", f"/api/admin/modules/{module['id']}", self.admin, json={"title": "Hydraulic systems"}))
        stored = self.ok(self.api("GET", f"/api/admin/modules/{module['id']}", self.admin))
        self.assertEqual((stored["title"], stored["is_free"]), ("Hydraulic systems", True))
        self.assertTrue(next(m for m in self.curriculum_book("A320")["modules"] if m["id"] == module["id"])["is_free"])

    def test_subjects_have_no_free_flag_and_books_are_paid_by_default(self) -> None:
        subject = self.ok(self.api("GET", f"/api/admin/subjects/{self.subject['id']}", self.admin))
        self.assertNotIn("is_free", subject)
        self.assertNotIn("is_free", self.ok(self.api("GET", "/api/curriculum"))[0])
        columns = self.sql(
            "SELECT table_name FROM information_schema.columns WHERE table_name IN ('subjects', 'books') AND column_name = 'is_free'"
        ).all()
        self.assertEqual(columns, [("books",)])
        self.assertFalse(self.curriculum_book("A320")["is_free"])

    def test_free_modules_are_open_and_paid_modules_need_access(self) -> None:
        self.ok(self.api("PUT", f"/api/admin/books/{self.book['id']}", self.admin, json={"is_free": True}))
        free = self.module(self.book, "Introduction", is_free=True)
        paid = self.module(self.book, "Hydraulics")
        self.assertEqual(self.content_status(free, None), 200)
        self.assertEqual(self.content_status(free, self.student), 200)
        self.assertEqual(self.content_status(paid, None), 401)
        self.assertEqual(self.content_status(paid, self.student), 403)
        self.assertEqual(self.content_status(paid, self.admin), 200)

    def test_paid_book_gates_free_chapters_and_chapter_flags_still_apply(self) -> None:
        free_chapter = self.module(self.book, "Sample", is_free=True)
        self.assertEqual(self.content_status(free_chapter, None), 401)
        self.assertEqual(self.content_status(free_chapter, self.student), 403)

        self.ok(self.api("PUT", f"/api/admin/books/{self.book['id']}", self.admin, json={"is_free": True}))
        self.assertEqual(self.content_status(free_chapter, None), 200)
        paid_chapter = self.module(self.book, "Paid chapter")
        self.assertEqual(self.content_status(paid_chapter, None), 401)

        self.ok(self.api("PUT", f"/api/admin/books/{self.book['id']}", self.admin, json={"is_free": False}))
        self.assertEqual(self.content_status(free_chapter, self.student), 403)
        self.grant("book", self.book["id"])
        self.assertEqual(self.content_status(free_chapter, self.student), 200)

    def test_book_or_subject_entitlement_opens_paid_modules(self) -> None:
        paid = self.module(self.book, "Hydraulics")
        other = self.module(self.other_book, "Engines")
        self.grant("book", self.book["id"])
        self.assertEqual(self.content_status(paid, self.student), 200)
        self.assertEqual(self.content_status(other, self.student), 403)
        self.grant("subject", self.subject["id"])
        self.assertEqual(self.content_status(other, self.student), 200)

    def test_an_active_plan_opens_paid_modules(self) -> None:
        paid = self.module(self.book, "Hydraulics")
        plan = self.ok(
            self.api(
                "POST",
                "/api/admin/plans",
                self.admin,
                json={"code": "pro", "name": "Pro", "price": "499.00", "duration_days": 30, "trial_days": 7},
            ),
            201,
        )
        self.ok(self.api("POST", "/api/subscriptions/trial", self.student, json={"plan_id": plan["id"]}), 201)
        self.assertEqual(self.content_status(paid, self.student), 200)
        self.sql("UPDATE subscriptions SET starts_at = now() - interval '9 days', ends_at = now() - interval '1 day'")
        self.assertEqual(self.content_status(paid, self.student), 403)

    # ------------------------------------------------------------ MCQ practice

    def test_practice_reveals_the_answer_only_after_an_answer_is_sent(self) -> None:
        free = self.module(self.book, "Introduction", is_free=True)
        question_id, options = self.question(free, "Which pump?")
        listed = self.ok(self.api("GET", f"/api/student/modules/{free['id']}/practice-questions", self.student))
        self.assertEqual([q["id"] for q in listed], [question_id])
        for option in listed[0]["options"]:
            self.assertNotIn("is_correct", option)
        self.assertNotIn("explanation", listed[0])

        wrong = self.ok(
            self.api("POST", "/api/student/practice-answers", self.student, json={"question_id": question_id, "selected_option_id": options["A"]}),
            201,
        )
        self.assertEqual(
            (wrong["is_correct"], wrong["correct_option_id"], wrong["explanation"]), (False, options["B"], "Which pump? explained")
        )
        right = self.ok(
            self.api("POST", "/api/student/practice-answers", self.student, json={"question_id": question_id, "selected_option_id": options["B"]}),
            201,
        )
        self.assertTrue(right["is_correct"])

    def test_practice_in_paid_modules_is_free_but_module_content_stays_paid(self) -> None:
        paid = self.module(self.book, "Hydraulics")
        question_id, options = self.question(paid, "Paid?")
        body = {"question_id": question_id, "selected_option_id": options["B"]}
        self.assertEqual(len(self.ok(self.api("GET", f"/api/student/modules/{paid['id']}/practice-questions", self.student))), 1)
        self.assertEqual(self.api("POST", "/api/student/practice-answers", self.student, json=body).status_code, 201)
        self.assertEqual(self.api("POST", "/api/student/practice-answers", None, json=body).status_code, 401)
        # The module's notes keep their Free/Paid rule.
        self.assertEqual(self.content_status(paid, self.student), 403)

    def test_mock_exam_only_questions_stay_out_of_practice_and_old_question_lists(self) -> None:
        free = self.module(self.book, "Introduction", is_free=True)
        created = self.ok(
            self.api(
                "POST",
                "/api/admin/subject-mock-exams/questions",
                self.admin,
                json={
                    "subject_id": self.subject["id"],
                    "question_text": "Subject-wide?",
                    "options": [{"option_text": "Yes", "is_correct": True}, {"option_text": "No"}],
                },
            ),
            201,
        )
        no = next(o["id"] for o in created["options"] if not o["is_correct"])
        response = self.api("POST", "/api/student/practice-answers", self.student, json={"question_id": created["id"], "selected_option_id": no})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.ok(self.api("GET", f"/api/student/modules/{free['id']}/practice-questions", self.student)), [])
        # The practice question admin API neither lists nor opens a Mock Exam question.
        self.assertNotIn(created["id"], [q["id"] for q in self.ok(self.api("GET", "/api/questions", self.admin))])
        self.assertEqual(self.api("GET", f"/api/questions/{created['id']}", self.admin).status_code, 404)

    def test_questions_take_the_subject_and_book_of_their_module(self) -> None:
        module = self.module(self.book, "Hydraulics")
        question_id, _ = self.question(module, "Scope?")
        stored = self.ok(self.api("GET", f"/api/questions/{question_id}", self.admin))
        self.assertEqual((stored["subject_id"], stored["book_id"]), (self.subject["id"], self.book["id"]))
        moved_to = self.module(self.other_book, "Engines")
        moved = self.ok(self.api("PATCH", f"/api/questions/{question_id}", self.admin, json={"module_id": moved_to["id"]}))
        self.assertEqual((moved["book_id"], moved["module_id"]), (self.other_book["id"], moved_to["id"]))
