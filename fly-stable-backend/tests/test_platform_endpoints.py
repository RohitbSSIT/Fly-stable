from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PlatformEndpointTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.subject = self.ok(
            self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Navigation", "code": "NAV"}), 201
        )
        book = self.ok(
            # A free book, so its free chapter opens without a plan (a paid book locks all of its chapters).
            self.api("POST", f"/api/admin/subjects/{self.subject['id']}/books", self.admin, json={"name": "Oxford", "is_free": True}),
            201,
        )
        self.module = self.ok(
            self.api(
                "POST",
                f"/api/admin/books/{book['id']}/modules",
                self.admin,
                json={"title": "The Earth", "is_published": True, "is_free": True},
            ),
            201,
        )
        self.ok(
            self.api(
                "POST", f"/api/admin/books/{book['id']}/modules", self.admin, json={"title": "Draft module"}
            ),
            201,
        )

    def test_curriculum_tree_lists_published_modules_only(self) -> None:
        tree = self.ok(self.api("GET", "/api/curriculum"))
        self.assertEqual([s["name"] for s in tree], ["Navigation"])
        self.assertEqual([b["name"] for b in tree[0]["books"]], ["Oxford"])
        self.assertEqual([m["title"] for m in tree[0]["books"][0]["modules"]], ["The Earth"])

    def test_performance_summary_counts_practice_and_progress(self) -> None:
        question = self.ok(
            self.api(
                "POST",
                "/api/questions",
                self.admin,
                json={"module_id": self.module["id"], "question_text": "Shape of the Earth?", "is_free": True},
            ),
            201,
        )
        option = self.ok(
            self.api(
                "POST",
                "/api/question-options",
                self.admin,
                json={"question_id": question["id"], "option_text": "Oblate", "option_key": "A", "is_correct": True},
            ),
            201,
        )
        self.ok(
            self.api(
                "POST",
                "/api/student/practice-answers",
                self.student,
                json={"question_id": question["id"], "selected_option_id": option["id"]},
            ),
            201,
        )
        self.ok(
            self.api("PUT", f"/api/student/modules/{self.module['id']}/progress", self.student, json={"status": "completed"})
        )

        summary = self.ok(self.api("GET", "/api/student/performance", self.student))
        self.assertEqual(summary["exams"], [])
        self.assertEqual(
            summary["subjects"],
            [
                {
                    "subject_id": self.subject["id"],
                    "subject_name": "Navigation",
                    "practice_answers": 1,
                    "practice_correct": 1,
                    "modules_completed": 1,
                }
            ],
        )

    def test_admin_overview_and_student_management(self) -> None:
        self.assertEqual(self.api("GET", "/api/admin/overview", self.student).status_code, 403)
        overview = self.ok(self.api("GET", "/api/admin/overview", self.admin))
        self.assertEqual((overview["students"], overview["revenue"]), (1, "0.00"))

        students = self.ok(self.api("GET", "/api/admin/students?search=STUDENT@", self.admin))
        self.assertEqual([s["email"] for s in students], ["student@example.com"])

        disabled = self.ok(
            self.api("PATCH", f"/api/admin/students/{students[0]['id']}/status", self.admin, json={"status": "inactive"})
        )
        self.assertEqual(disabled["status"], "inactive")
        self.assertEqual(self.api("GET", "/api/auth/me", self.student).status_code, 403)

        self.assertEqual(self.api("GET", "/api/auth/me", self.admin).status_code, 403)  # student accounts only
        admin_id = self.ok(self.api("GET", "/api/admin/me", self.admin))["user_id"]
        response = self.api("PATCH", f"/api/admin/students/{admin_id}/status", self.admin, json={"status": "inactive"})
        self.assertEqual(response.status_code, 404)  # admins are not managed here
