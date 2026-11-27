"""A subject has no limit on its number of books (the three-book limit was removed in 5b0d0fc)."""

from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class BookLimitTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9876500031", admin=True)
        self.subject = self.ok(self.api("POST", "/api/admin/subjects", self.admin, json={"name": "Navigation", "code": "NAV"}), 201)

    def create_book(self, name: str):
        return self.api("POST", f"/api/admin/subjects/{self.subject['id']}/books", self.admin, json={"name": name})

    def test_any_number_of_active_books_and_reactivation(self) -> None:
        books = [self.ok(self.create_book(f"Book {n}"), 201) for n in range(5)]

        self.ok(self.api("DELETE", f"/api/admin/books/{books[0]['id']}", self.admin))
        listed = self.ok(self.api("GET", f"/api/admin/subjects/{self.subject['id']}/books", self.admin))
        self.assertEqual(len(listed), 5)
        self.assertEqual([(b["name"], b["is_active"]) for b in listed][-1], ("Book 0", False))  # inactive listed last

        # Re-activating is allowed however many books are active.
        reactivated = self.ok(self.api("PUT", f"/api/admin/books/{books[0]['id']}", self.admin, json={"is_active": True}))
        self.assertTrue(reactivated["is_active"])
        self.ok(self.create_book("Book 5"), 201)
        active = [b for b in self.ok(self.api("GET", f"/api/admin/subjects/{self.subject['id']}/books", self.admin)) if b["is_active"]]
        self.assertEqual(len(active), 6)
