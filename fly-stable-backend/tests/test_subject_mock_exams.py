"""Subject-wise mock exams: banks, random selection, timing, scoring, review and admin tools."""

from datetime import timedelta
from decimal import Decimal

from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models import Book, Module, Question, QuestionOption, Subject
from tests.postgres_support import PostgresTestCase, requires_postgres

BASE = "/api/student/subject-mock-exams"
ADMIN = "/api/admin/subject-mock-exams"

REGULAR_SUBJECTS = (
    ("Aviation Meteorology", "MET"),
    ("Air Regulations", "REG"),
    ("Air Navigation", "NAV"),
    ("Technical General", "TGEN"),
    ("Radio Telephony", "RT"),
)
TECH_BOOKS = ("A320", "B737", "ATR72")


@requires_postgres
class SubjectMockExamTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.subjects: dict[str, str] = {}
        self.books: dict[str, str] = {}
        self.modules: dict[str, str] = {}
        with Session(self.engine) as db:
            for order, (name, code) in enumerate(REGULAR_SUBJECTS):
                subject = self._subject(db, name, code, order)
                # Two books per subject: a subject-wide exam draws from both.
                for book_name in ("Part 1", "Part 2"):
                    module = self._module(db, subject, f"{code} {book_name}")
                    self._questions(db, module, f"{code}-{book_name[-1]}", 4)
            tech = self._subject(db, "Technical Subject", "TECH", 10)
            for book_name in TECH_BOOKS:
                module = self._module(db, tech, book_name)
                self._questions(db, module, book_name, 6)
            db.commit()
        # Small papers keep the tests fast; the defaults are checked separately.
        for name, _ in REGULAR_SUBJECTS:
            self.configure(name, total=4)
        self.configure("Technical Subject", total=4, per_book=True)

    # ------------------------------------------------------------ fixtures

    def _subject(self, db: Session, name: str, code: str, order: int) -> Subject:
        subject = Subject(name=name, code=code, display_order=order, is_active=True)
        db.add(subject)
        db.flush()
        self.subjects[name] = str(subject.id)
        return subject

    def _module(self, db: Session, subject: Subject, book_name: str) -> Module:
        book = Book(subject_id=subject.id, name=book_name, is_active=True)
        db.add(book)
        db.flush()
        module = Module(book_id=book.id, title=f"{book_name} chapter", is_published=True)
        db.add(module)
        db.flush()
        self.books[book_name] = str(book.id)
        self.modules[book_name] = str(module.id)
        return module

    def _questions(self, db: Session, module: Module | None, prefix: str, count: int, *, subject_id=None, book_id=None) -> list[str]:
        """Add questions under a chapter, or (module None) under a book or the subject only."""
        if module is not None:
            book_id = module.book_id
            subject_id = db.get(Book, module.book_id).subject_id
        ids: list[str] = []
        for number in range(count):
            question = Question(
                section="mock_exam",
                subject_id=subject_id,
                book_id=book_id,
                module_id=module.id if module is not None else None,
                question_text=f"{prefix} question {number}",
                explanation=f"{prefix} explanation {number}",
                is_active=True,
            )
            db.add(question)
            db.flush()
            db.add_all(
                QuestionOption(
                    question_id=question.id,
                    option_text=f"{prefix} {number} option {key}",
                    option_key=key,
                    is_correct=key == "A",
                    display_order=index,
                )
                for index, key in enumerate("ABCD")
            )
            ids.append(str(question.id))
        return ids

    def configure(self, subject: str, *, total: int, minutes: int = 30, per_book: bool = False, active: bool = True) -> dict:
        return self.ok(
            self.api(
                "PUT",
                f"{ADMIN}/configurations/{self.subjects[subject]}",
                self.admin,
                json={"per_book": per_book, "total_questions": total, "duration_minutes": minutes, "is_active": active},
            )
        )

    def start(self, subject: str, book: str | None = None, token: str | None = None, expected: int = 201) -> dict:
        body = {"subject_id": self.subjects[subject], "book_id": self.books[book] if book else None}
        return self.ok(self.api("POST", f"{BASE}/attempts", token or self.student, json=body), expected)

    def paper(self, attempt_id: str) -> list[dict]:
        return self.ok(self.api("GET", f"{BASE}/attempts/{attempt_id}/questions", self.student))

    def submit(self, attempt_id: str, answers: list[dict] | None = None) -> dict:
        return self.ok(self.api("POST", f"{BASE}/attempts/{attempt_id}/submit", self.student, json={"answers": answers or []}))

    def correct_option(self, question_id: str) -> str:
        return str(self.sql("SELECT id FROM question_options WHERE question_id = :q AND is_correct", q=question_id).scalar_one())

    def wrong_option(self, question_id: str) -> str:
        return str(self.sql("SELECT id FROM question_options WHERE question_id = :q AND NOT is_correct LIMIT 1", q=question_id).scalar_one())

    # ------------------------------------------------------------ subjects and configuration

    def test_admin_sees_default_configuration_for_new_subjects(self) -> None:
        self.sql("DELETE FROM mock_exam_configurations")
        configs = {c["subject_name"]: c for c in self.ok(self.api("GET", f"{ADMIN}/configurations", self.admin))}
        expected = {
            "Aviation Meteorology": (False, 50, 120),
            "Air Regulations": (False, 50, 120),
            "Air Navigation": (False, 100, 180),
            "Technical General": (False, 100, 180),
            "Radio Telephony": (False, 50, 75),
            "Technical Subject": (True, 50, 75),
        }
        for name, values in expected.items():
            config = configs[name]
            self.assertEqual((config["per_book"], config["total_questions"], config["duration_minutes"]), values, name)
            self.assertFalse(config["configured"])
            self.assertFalse(config["is_active"])
        self.assertEqual(configs["Air Navigation"]["available_questions"], 8)
        self.assertEqual({b["book_name"]: b["available_questions"] for b in configs["Technical Subject"]["books"]}, dict.fromkeys(TECH_BOOKS, 6))
        # Not configured yet: students see no exams.
        self.assertEqual(self.ok(self.api("GET", f"{BASE}/subjects", self.student)), [])

    def test_students_see_active_subjects_with_bank_sizes(self) -> None:
        self.configure("Radio Telephony", total=4, active=False)
        subjects = {s["subject_name"]: s for s in self.ok(self.api("GET", f"{BASE}/subjects", self.student))}
        self.assertNotIn("Radio Telephony", subjects)
        self.assertEqual(subjects["Air Navigation"]["available_questions"], 8)
        self.assertTrue(subjects["Air Navigation"]["can_start"])
        tech = subjects["Technical Subject"]
        self.assertTrue(tech["per_book"])
        self.assertEqual({b["book_name"] for b in tech["books"]}, set(TECH_BOOKS))
        books = self.ok(self.api("GET", f"{BASE}/subjects/{self.subjects['Technical Subject']}/books", self.student))
        self.assertEqual({b["available_questions"] for b in books}, {6})

    def test_students_cannot_use_admin_endpoints(self) -> None:
        self.assertEqual(self.api("GET", f"{ADMIN}/configurations", self.student).status_code, 403)
        self.assertEqual(self.api("GET", f"{ADMIN}/questions", self.student).status_code, 403)
        self.assertEqual(
            self.api("PUT", f"{ADMIN}/configurations/{self.subjects['Air Navigation']}", self.student, json={"per_book": False, "total_questions": 1, "duration_minutes": 1}).status_code,
            403,
        )
        self.assertEqual(self.api("GET", f"{BASE}/subjects").status_code, 401)

    # ------------------------------------------------------------ question selection

    def test_each_subject_draws_only_its_own_questions(self) -> None:
        for name, code in REGULAR_SUBJECTS:
            attempt = self.start(name)
            texts = [q["question_text"] for q in self.paper(attempt["id"])]
            self.assertEqual(len(texts), 4, name)
            self.assertTrue(all(text.startswith(f"{code}-") for text in texts), (name, texts))
            self.submit(attempt["id"])

    def test_technical_subject_books_are_never_mixed(self) -> None:
        for book in TECH_BOOKS:
            for _ in range(2):
                attempt = self.start("Technical Subject", book)
                self.assertEqual(attempt["book_name"], book)
                texts = [q["question_text"] for q in self.paper(attempt["id"])]
                self.assertEqual(len(texts), 4)
                self.assertTrue(all(text.startswith(f"{book} ") for text in texts), (book, texts))
                self.submit(attempt["id"])

    def test_book_choice_is_validated(self) -> None:
        self.assertEqual(self.api("POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Technical Subject"]}).status_code, 422)
        foreign_book = self.api(
            "POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Technical Subject"], "book_id": self.books["NAV Part 1"]}
        )
        self.assertEqual(foreign_book.status_code, 404)
        with_book = self.api(
            "POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Air Navigation"], "book_id": self.books["NAV Part 1"]}
        )
        self.assertEqual(with_book.status_code, 422)

    def test_configured_count_random_order_and_a_new_combination(self) -> None:
        first = self.start("Air Navigation")
        first_paper = self.paper(first["id"])
        self.assertEqual([q["question_order"] for q in first_paper], [1, 2, 3, 4])
        self.submit(first["id"])
        second = self.start("Air Navigation")
        second_ids = {q["question_id"] for q in self.paper(second["id"])}
        self.submit(second["id"])
        # Eight questions, four per paper: the second paper avoids the first one's questions.
        self.assertTrue(second_ids.isdisjoint({q["question_id"] for q in first_paper}))
        self.assertEqual(self.sql("SELECT count(*) FROM mock_exam_attempts").scalar_one(), 2)

        # With the whole bank in every paper, the order still changes between attempts.
        self.configure("Air Navigation", total=8)
        orders = set()
        for _ in range(4):
            attempt = self.start("Air Navigation")
            orders.add(tuple(q["question_id"] for q in self.paper(attempt["id"])))
            self.submit(attempt["id"])
        self.assertGreater(len(orders), 1)

    def test_not_enough_questions_blocks_the_start(self) -> None:
        self.configure("Air Regulations", total=10)
        response = self.api("POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Air Regulations"]})
        self.assertEqual(response.status_code, 409)
        self.assertIn("needs 10 questions", response.json()["detail"])
        self.assertIn("has 8 available", response.json()["detail"])
        listed = {s["subject_name"]: s for s in self.ok(self.api("GET", f"{BASE}/subjects", self.student))}
        self.assertFalse(listed["Air Regulations"]["can_start"])

        self.configure("Technical Subject", total=7, per_book=True)
        response = self.api(
            "POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Technical Subject"], "book_id": self.books["B737"]}
        )
        self.assertEqual(response.status_code, 409)
        self.assertIn("the book B737 has 6 available", response.json()["detail"])

    def test_inactive_and_unpublished_questions_are_not_drawn(self) -> None:
        self.sql("UPDATE questions SET is_active = false WHERE question_text LIKE 'RT-1%'")
        self.sql(
            "UPDATE modules SET is_published = false WHERE id = :m", m=self.modules["RT Part 2"]
        )
        response = self.api("POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Radio Telephony"]})
        self.assertEqual(response.status_code, 409)
        self.assertIn("has 0 available", response.json()["detail"])

    # ------------------------------------------------------------ taking the exam

    def test_paper_hides_the_answer_key(self) -> None:
        attempt = self.start("Aviation Meteorology")
        response = self.api("GET", f"{BASE}/attempts/{attempt['id']}/questions", self.student)
        body = response.text
        for question in response.json():
            self.assertEqual([o["label"] for o in question["options"]], ["A", "B", "C", "D"])
            self.assertEqual(set(question), {"question_id", "question_order", "question_text", "options", "selected_option_id"})
            self.assertEqual(set(question["options"][0]), {"id", "label", "option_text"})
        self.assertNotIn("is_correct", body)
        self.assertNotIn("explanation", body)
        self.assertIsNone(attempt["correct_answers"])
        self.assertIsNone(attempt["percentage"])

    def test_answers_are_saved_changed_cleared_and_kept_after_reload(self) -> None:
        attempt = self.start("Air Regulations")
        paper = self.paper(attempt["id"])
        first, second = paper[0], paper[1]
        url = f"{BASE}/attempts/{attempt['id']}/answers"
        self.ok(self.api("PUT", url, self.student, json=[{"question_id": first["question_id"], "selected_option_id": first["options"][0]["id"]}]))
        self.ok(self.api("PUT", url, self.student, json=[{"question_id": first["question_id"], "selected_option_id": first["options"][2]["id"]}]))
        self.ok(self.api("PUT", url, self.student, json=[{"question_id": second["question_id"], "selected_option_id": second["options"][1]["id"]}]))
        self.ok(self.api("PUT", url, self.student, json=[{"question_id": second["question_id"], "selected_option_id": None}]))

        reloaded = {q["question_id"]: q["selected_option_id"] for q in self.paper(attempt["id"])}
        self.assertEqual(reloaded[first["question_id"]], first["options"][2]["id"])
        self.assertIsNone(reloaded[second["question_id"]])
        self.assertEqual(self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}", self.student))["answered_questions"], 1)

        # Options of another question, and questions outside the paper, are refused.
        bad_option = self.api("PUT", url, self.student, json=[{"question_id": first["question_id"], "selected_option_id": second["options"][0]["id"]}])
        self.assertEqual(bad_option.status_code, 422)
        outside = self.sql("SELECT id FROM questions WHERE question_text LIKE 'NAV-%' LIMIT 1").scalar_one()
        self.assertEqual(self.api("PUT", url, self.student, json=[{"question_id": str(outside), "selected_option_id": None}]).status_code, 422)

    def test_the_timer_survives_a_reload_and_start_resumes(self) -> None:
        attempt = self.start("Air Navigation")
        again = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}", self.student))
        self.assertEqual(again["expires_at"], attempt["expires_at"])
        resumed = self.start("Air Navigation", expected=200)
        self.assertEqual(resumed["id"], attempt["id"])
        self.assertEqual(resumed["expires_at"], attempt["expires_at"])
        active = self.ok(self.api("GET", f"{BASE}/attempts/active", self.student))
        self.assertEqual(active["id"], attempt["id"])
        stored = self.sql("SELECT started_at, expires_at FROM mock_exam_attempts WHERE id = :a", a=attempt["id"]).one()
        self.assertEqual(stored.expires_at - stored.started_at, timedelta(minutes=30))

    def test_only_one_exam_at_a_time(self) -> None:
        self.start("Air Navigation")
        response = self.api("POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Radio Telephony"]})
        self.assertEqual(response.status_code, 409)
        self.assertIn("in progress", response.json()["detail"])

    def test_running_exams_keep_their_settings(self) -> None:
        attempt = self.start("Air Navigation")
        self.configure("Air Navigation", total=6, minutes=90)
        kept = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}", self.student))
        self.assertEqual((kept["total_questions"], kept["duration_minutes"], kept["expires_at"]), (4, 30, attempt["expires_at"]))
        self.assertEqual(len(self.paper(attempt["id"])), 4)
        self.submit(attempt["id"])
        fresh = self.start("Air Navigation")
        self.assertEqual((fresh["total_questions"], fresh["duration_minutes"]), (6, 90))
        self.assertEqual(len(self.paper(fresh["id"])), 6)

    # ------------------------------------------------------------ results

    def test_manual_submit_scores_once_and_locks_answers(self) -> None:
        attempt = self.start("Air Navigation")
        paper = self.paper(attempt["id"])
        q1, q2, q3, q4 = (q["question_id"] for q in paper)
        self.ok(
            self.api(
                "PUT",
                f"{BASE}/attempts/{attempt['id']}/answers",
                self.student,
                json=[{"question_id": q1, "selected_option_id": self.correct_option(q1)}, {"question_id": q2, "selected_option_id": self.wrong_option(q2)}],
            )
        )
        # The last answer comes with the submission.
        result = self.submit(attempt["id"], [{"question_id": q3, "selected_option_id": self.correct_option(q3)}])
        self.assertEqual(result["status"], "submitted")
        self.assertEqual(
            (result["correct_answers"], result["incorrect_answers"], result["unanswered_questions"], result["total_questions"]),
            (2, 1, 1, 4),
        )
        self.assertEqual(Decimal(result["percentage"]), Decimal("50.00"))
        self.assertGreaterEqual(result["time_taken_seconds"], 0)
        self.assertIsNotNone(result["submitted_at"])

        again = self.api("POST", f"{BASE}/attempts/{attempt['id']}/submit", self.student, json={"answers": []})
        self.assertEqual(again.status_code, 409)
        change = self.api(
            "PUT", f"{BASE}/attempts/{attempt['id']}/answers", self.student, json=[{"question_id": q4, "selected_option_id": self.correct_option(q4)}]
        )
        self.assertEqual(change.status_code, 409)
        self.assertEqual(self.api("GET", f"{BASE}/attempts/{attempt['id']}/questions", self.student).status_code, 409)
        stored = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/result", self.student))
        self.assertEqual((stored["correct_answers"], Decimal(stored["percentage"])), (2, Decimal("50.00")))

    def test_percentage_is_out_of_all_questions_rounded_to_two_places(self) -> None:
        self.configure("Air Regulations", total=3)
        attempt = self.start("Air Regulations")
        ids = [q["question_id"] for q in self.paper(attempt["id"])]
        result = self.submit(attempt["id"], [{"question_id": i, "selected_option_id": self.correct_option(i)} for i in ids[:2]])
        self.assertEqual(Decimal(result["percentage"]), Decimal("66.67"))
        self.assertEqual(result["unanswered_questions"], 1)

    def test_review_shows_answers_correct_options_and_explanations(self) -> None:
        attempt = self.start("Radio Telephony")
        self.assertEqual(self.api("GET", f"{BASE}/attempts/{attempt['id']}/review", self.student).status_code, 409)
        self.assertEqual(self.api("GET", f"{BASE}/attempts/{attempt['id']}/result", self.student).status_code, 409)
        ids = [q["question_id"] for q in self.paper(attempt["id"])]
        self.submit(
            attempt["id"],
            [
                {"question_id": ids[0], "selected_option_id": self.correct_option(ids[0])},
                {"question_id": ids[1], "selected_option_id": self.wrong_option(ids[1])},
            ],
        )
        review = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/review", self.student))
        self.assertEqual([r["status"] for r in review], ["correct", "incorrect", "not_attempted", "not_attempted"])
        for item in review:
            self.assertEqual(item["correct_option_id"], self.correct_option(item["question_id"]))
            self.assertIn(item["correct_option_id"], [o["id"] for o in item["options"]])
            self.assertTrue(item["explanation"].startswith("RT-"))
        self.assertEqual(review[1]["selected_option_id"], self.wrong_option(ids[1]))

        # A later answer-key change does not rewrite a finished result.
        self.sql("UPDATE question_options SET is_correct = NOT is_correct WHERE question_id = :q", q=ids[0])
        self.assertEqual(self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/review", self.student))[0]["status"], "correct")

    def test_time_out_finalizes_with_the_saved_answers(self) -> None:
        attempt = self.start("Technical General")
        ids = [q["question_id"] for q in self.paper(attempt["id"])]
        self.ok(
            self.api("PUT", f"{BASE}/attempts/{attempt['id']}/answers", self.student, json=[{"question_id": ids[0], "selected_option_id": self.correct_option(ids[0])}])
        )
        self.sql(
            "UPDATE mock_exam_attempts SET started_at = started_at - interval '2 hours', expires_at = now() - interval '5 minutes' WHERE id = :a",
            a=attempt["id"],
        )
        # The next save is refused, and the attempt is finalized by the server.
        late = self.api(
            "PUT", f"{BASE}/attempts/{attempt['id']}/answers", self.student, json=[{"question_id": ids[1], "selected_option_id": self.correct_option(ids[1])}]
        )
        self.assertEqual(late.status_code, 409)
        result = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/result", self.student))
        self.assertEqual(result["status"], "expired")
        self.assertEqual((result["correct_answers"], result["unanswered_questions"]), (1, 3))
        self.assertEqual(Decimal(result["percentage"]), Decimal("25.00"))
        # Time taken runs to the deadline: about two hours minus five minutes.
        self.assertAlmostEqual(result["time_taken_seconds"], 2 * 3600 - 5 * 60, delta=60)
        self.assertEqual(self.api("POST", f"{BASE}/attempts/{attempt['id']}/submit", self.student, json={"answers": []}).status_code, 409)

    def test_the_automatic_submit_at_the_deadline_counts_its_answers(self) -> None:
        attempt = self.start("Technical General")
        ids = [q["question_id"] for q in self.paper(attempt["id"])]
        # The page submits when its countdown reaches zero; the request arrives just after the deadline.
        self.sql("UPDATE mock_exam_attempts SET expires_at = now() - interval '5 seconds' WHERE id = :a", a=attempt["id"])
        result = self.submit(attempt["id"], [{"question_id": ids[0], "selected_option_id": self.correct_option(ids[0])}])
        self.assertEqual((result["status"], result["correct_answers"]), ("expired", 1))
        self.assertEqual(result["submitted_at"], result["expires_at"])

    def test_expired_attempts_are_closed_without_the_student_returning(self) -> None:
        attempt = self.start("Technical General")
        self.sql("UPDATE mock_exam_attempts SET expires_at = now() - interval '1 hour' WHERE id = :a", a=attempt["id"])
        history = self.ok(self.api("GET", f"{BASE}/attempts", self.student))
        self.assertEqual(history[0]["status"], "expired")
        self.assertIsNone(self.ok(self.api("GET", f"{BASE}/attempts/active", self.student)))
        # The student can start again straight away.
        self.start("Technical General")

    def test_attempts_are_private_to_their_owner(self) -> None:
        attempt = self.start("Air Navigation")
        other = self.register("other@example.com", "9000000003")
        for method, path in (
            ("GET", ""),
            ("GET", "/questions"),
            ("GET", "/result"),
            ("GET", "/review"),
        ):
            self.assertEqual(self.api(method, f"{BASE}/attempts/{attempt['id']}{path}", other).status_code, 404, path)
        self.assertEqual(self.api("PUT", f"{BASE}/attempts/{attempt['id']}/answers", other, json=[]).status_code, 404)
        self.assertEqual(self.api("POST", f"{BASE}/attempts/{attempt['id']}/submit", other, json={"answers": []}).status_code, 404)
        self.assertEqual(self.ok(self.api("GET", f"{BASE}/attempts", other)), [])

    def test_mock_exams_are_open_to_every_student_without_a_plan(self) -> None:
        # Even when every chapter is paid, a student with no plan can take and finish a mock exam.
        self.sql("UPDATE modules SET is_free = false")
        attempt = self.start("Air Navigation")
        result = self.submit(attempt["id"])
        self.assertEqual(result["status"], "submitted")
        self.assertEqual(self.api("POST", f"{BASE}/attempts", None, json={"subject_id": self.subjects["Air Navigation"]}).status_code, 401)

    def test_no_pass_mark_anywhere(self) -> None:
        listed = self.ok(self.api("GET", f"{BASE}/subjects", self.student))
        config = self.ok(self.api("GET", f"{ADMIN}/configurations", self.admin))
        attempt = self.start("Air Navigation")
        result = self.submit(attempt["id"])
        stored = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/result", self.student))
        history = self.ok(self.api("GET", f"{BASE}/attempts", self.student))
        for payload in (*listed, *config, attempt, result, stored, *history):
            self.assertNotIn("passing_percentage", payload)
            self.assertNotIn("is_passed", payload)
        columns = self.sql(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name IN ('mock_exam_configurations', 'mock_exam_attempts') AND column_name IN ('passing_percentage', 'is_passed')"
        ).all()
        self.assertEqual(columns, [])

    def test_book_less_questions_count_for_the_subject_but_not_for_a_book(self) -> None:
        with Session(self.engine) as db:
            self._questions(db, None, "NAVX", 3, subject_id=self.subjects["Air Navigation"])
            self._questions(db, None, "TECHX", 5, subject_id=self.subjects["Technical Subject"])
            # A question placed on a book without a chapter belongs to that book.
            self._questions(db, None, "A320X", 1, subject_id=self.subjects["Technical Subject"], book_id=self.books["A320"])
            db.commit()
        listed = {s["subject_name"]: s for s in self.ok(self.api("GET", f"{BASE}/subjects", self.student))}
        self.assertEqual(listed["Air Navigation"]["available_questions"], 11)
        books = {b["book_name"]: b["available_questions"] for b in listed["Technical Subject"]["books"]}
        self.assertEqual(books, {"A320": 7, "B737": 6, "ATR72": 6})
        config = {c["subject_name"]: c for c in self.ok(self.api("GET", f"{ADMIN}/configurations", self.admin))}
        self.assertEqual(config["Technical Subject"]["questions_without_book"], 5)

        # Whole-subject exam: the book-less questions can be drawn.
        self.configure("Air Navigation", total=11)
        attempt = self.start("Air Navigation")
        texts = [q["question_text"] for q in self.paper(attempt["id"])]
        self.assertEqual(sum(text.startswith("NAVX") for text in texts), 3)
        self.submit(attempt["id"])

        # Per-book exam: never a book-less question, never another book's question.
        self.configure("Technical Subject", total=7, per_book=True)
        attempt = self.start("Technical Subject", "A320")
        texts = [q["question_text"] for q in self.paper(attempt["id"])]
        self.assertEqual(len(texts), 7)
        self.assertTrue(all(text.startswith("A320") for text in texts), texts)
        self.submit(attempt["id"])

    def test_history_and_dashboard_list_finished_exams(self) -> None:
        attempt = self.start("Technical Subject", "A320")
        self.submit(attempt["id"])
        history = self.ok(self.api("GET", f"{BASE}/attempts", self.student))
        self.assertEqual([(h["subject_name"], h["book_name"], h["status"]) for h in history], [("Technical Subject", "A320", "submitted")])
        exams = self.ok(self.api("GET", "/api/student/performance", self.student))["exams"]
        self.assertEqual(exams[0]["exam_title"], "Technical Subject · A320 Mock Exam")
        self.assertEqual(exams[0]["attempt_id"], attempt["id"])

    # ------------------------------------------------------------ admin question bank

    def question_body(self, **overrides) -> dict:
        body = {
            "subject_id": self.subjects["Technical Subject"],
            "book_id": self.books["A320"],
            "module_id": self.modules["A320"],
            "question_text": "What powers the A320 yellow hydraulic system?",
            "explanation": "An engine-driven pump on engine 2.",
            "options": [
                {"option_text": "Engine 2 pump", "is_correct": True},
                {"option_text": "Engine 1 pump"},
                {"option_text": "RAT"},
                {"option_text": "APU"},
            ],
        }
        return {**body, **overrides}

    def test_admin_adds_edits_filters_and_deletes_questions(self) -> None:
        created = self.ok(self.api("POST", f"{ADMIN}/questions", self.admin, json=self.question_body()), 201)
        self.assertEqual((created["subject_name"], created["book_name"]), ("Technical Subject", "A320"))
        self.assertTrue(created["eligible"])
        self.assertEqual([o["option_key"] for o in created["options"]], ["A", "B", "C", "D"])

        listed = self.ok(self.api("GET", f"{ADMIN}/questions?book_id={self.books['A320']}", self.admin))
        self.assertEqual(listed["total"], 7)
        self.assertTrue(all(q["book_name"] == "A320" for q in listed["items"]))
        found = self.ok(self.api("GET", f"{ADMIN}/questions?subject_id={self.subjects['Technical Subject']}&search=hydraulic", self.admin))
        self.assertEqual([q["id"] for q in found["items"]], [created["id"]])
        self.assertEqual(self.ok(self.api("GET", f"{ADMIN}/questions?search=%25", self.admin))["total"], 0)

        edited = self.ok(
            self.api(
                "PUT",
                f"{ADMIN}/questions/{created['id']}",
                self.admin,
                json=self.question_body(
                    question_text="Which pump powers the yellow system?",
                    options=[{"option_text": "Engine 2 pump", "is_correct": True}, {"option_text": "Engine 1 pump"}, {"option_text": "RAT"}],
                ),
            )
        )
        self.assertEqual(edited["question_text"], "Which pump powers the yellow system?")
        self.assertEqual(len(edited["options"]), 3)
        self.assertEqual(edited["options"][0]["id"], created["options"][0]["id"])

        deleted = self.ok(self.api("DELETE", f"{ADMIN}/questions/{created['id']}", self.admin))
        self.assertEqual(deleted["result"], "deleted")
        self.assertEqual(self.api("GET", f"{ADMIN}/questions/{created['id']}", self.admin).status_code, 404)

    def test_question_data_is_validated(self) -> None:
        cases = {
            "book of another subject": self.question_body(book_id=self.books["NAV Part 1"], module_id=self.modules["NAV Part 1"]),
            "chapter of another book": self.question_body(module_id=self.modules["B737"]),
            "two correct options": self.question_body(options=[{"option_text": "a", "is_correct": True}, {"option_text": "b", "is_correct": True}]),
            "no correct option": self.question_body(options=[{"option_text": "a"}, {"option_text": "b"}]),
            "one option": self.question_body(options=[{"option_text": "a", "is_correct": True}]),
            "blank text": self.question_body(question_text="   "),
            "duplicate options": self.question_body(options=[{"option_text": "Same", "is_correct": True}, {"option_text": "same"}]),
            "chapter without its book": self.question_body(book_id=None),
            "unknown subject": self.question_body(subject_id="00000000-0000-0000-0000-000000000000", book_id=None, module_id=None),
        }
        for name, body in cases.items():
            self.assertEqual(self.api("POST", f"{ADMIN}/questions", self.admin, json=body).status_code, 422, name)

    def test_book_and_chapter_are_optional_for_admin_questions(self) -> None:
        subject_only = self.ok(
            self.api(
                "POST",
                f"{ADMIN}/questions",
                self.admin,
                json=self.question_body(subject_id=self.subjects["Air Navigation"], book_id=None, module_id=None, question_text="Subject-wide question?"),
            ),
            201,
        )
        self.assertEqual(
            (subject_only["subject_name"], subject_only["book_id"], subject_only["module_id"], subject_only["eligible"]),
            ("Air Navigation", None, None, True),
        )
        book_only = self.ok(self.api("POST", f"{ADMIN}/questions", self.admin, json=self.question_body(module_id=None)), 201)
        self.assertEqual((book_only["book_name"], book_only["module_id"]), ("A320", None))

        # Editing moves a question between scopes; the subject filter still separates subjects.
        moved = self.ok(
            self.api(
                "PUT",
                f"{ADMIN}/questions/{book_only['id']}",
                self.admin,
                json=self.question_body(subject_id=self.subjects["Air Regulations"], book_id=None, module_id=None),
            )
        )
        self.assertEqual((moved["subject_name"], moved["book_id"], moved["module_id"]), ("Air Regulations", None, None))
        nav = self.ok(self.api("GET", f"{ADMIN}/questions?subject_id={self.subjects['Air Navigation']}", self.admin))
        self.assertIn(subject_only["id"], [q["id"] for q in nav["items"]])
        self.assertNotIn(moved["id"], [q["id"] for q in nav["items"]])
        # The database refuses a chapter without a book, or a book of another subject.
        with self.assertRaisesRegex(DBAPIError, "ck_questions_module_needs_book"):
            self.sql("UPDATE questions SET book_id = NULL, module_id = :m WHERE id = :q", m=self.modules["A320"], q=moved["id"])
        with self.assertRaisesRegex(DBAPIError, "fk_questions_book_in_subject"):
            self.sql("UPDATE questions SET book_id = :b WHERE id = :q", b=self.books["NAV Part 1"], q=moved["id"])

    def test_technical_subject_questions_need_a_book(self) -> None:
        # Technical Subject is examined one book at a time: a question without a book is refused,
        # on create and on edit; a chapter is still optional.
        response = self.api("POST", f"{ADMIN}/questions", self.admin, json=self.question_body(book_id=None, module_id=None))
        self.assertEqual(response.status_code, 422)
        self.assertIn("Choose a book", response.json()["detail"])
        created = self.ok(self.api("POST", f"{ADMIN}/questions", self.admin, json=self.question_body(module_id=None)), 201)
        edit = self.api("PUT", f"{ADMIN}/questions/{created['id']}", self.admin, json=self.question_body(book_id=None, module_id=None))
        self.assertEqual(edit.status_code, 422)
        self.assertEqual(self.ok(self.api("GET", f"{ADMIN}/questions/{created['id']}", self.admin))["book_name"], "A320")
        # Without a saved setting, the subject's default (one book per exam) applies too.
        self.sql("DELETE FROM mock_exam_configurations WHERE subject_id = :s", s=self.subjects["Technical Subject"])
        response = self.api("POST", f"{ADMIN}/questions", self.admin, json=self.question_body(book_id=None, module_id=None))
        self.assertEqual(response.status_code, 422)

    def test_questions_used_in_results_are_deactivated_not_deleted(self) -> None:
        self.configure("Technical Subject", total=6, per_book=True)
        attempt = self.start("Technical Subject", "B737")
        question_id = self.paper(attempt["id"])[0]["question_id"]
        self.submit(attempt["id"])
        response = self.ok(self.api("DELETE", f"{ADMIN}/questions/{question_id}", self.admin))
        self.assertEqual(response["result"], "deactivated")
        self.assertFalse(self.sql("SELECT is_active FROM questions WHERE id = :q", q=question_id).scalar_one())
        # The bank shrinks (5 left of the 6 needed), and the old review still shows the question.
        blocked = self.api("POST", f"{BASE}/attempts", self.student, json={"subject_id": self.subjects["Technical Subject"], "book_id": self.books["B737"]})
        self.assertEqual(blocked.status_code, 409)
        review = self.ok(self.api("GET", f"{BASE}/attempts/{attempt['id']}/review", self.student))
        self.assertIn(question_id, [r["question_id"] for r in review])

    def test_admin_overview_counts_live_mock_exams(self) -> None:
        self.configure("Radio Telephony", total=4, active=False)
        overview = self.ok(self.api("GET", "/api/admin/overview", self.admin))
        # Four regular subjects plus Technical Subject; Radio Telephony is switched off.
        self.assertEqual(overview["live_mock_exams"], 5)

    def test_configuration_values_are_validated(self) -> None:
        url = f"{ADMIN}/configurations/{self.subjects['Air Navigation']}"
        for body in (
            {"per_book": False, "total_questions": 0, "duration_minutes": 30},
            {"per_book": False, "total_questions": 10, "duration_minutes": 0},
            {"per_book": False, "total_questions": 501, "duration_minutes": 30},
            {"per_book": False, "total_questions": 10, "duration_minutes": 601},
        ):
            self.assertEqual(self.api("PUT", url, self.admin, json=body).status_code, 422, body)
        saved = self.configure("Air Navigation", total=100, minutes=180)
        self.assertEqual((saved["total_questions"], saved["duration_minutes"], saved["configured"]), (100, 180, True))
