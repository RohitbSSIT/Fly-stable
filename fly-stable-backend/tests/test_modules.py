"""Modules belong to books (book_id), so Book 1 and Book 2 have separate lists."""

import uuid


def test_admin_creates_module_under_book(client, factory, admin_user, admin_headers):
    book = factory.book(factory.subject())

    response = client.post(
        f"/api/admin/books/{book.id}/modules",
        json={"title": "Basic Concepts", "display_order": 1, "is_free": True,
              "is_published": True},
        headers=admin_headers,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["book_id"] == str(book.id)
    assert body["is_free"] is True


def test_module_cannot_be_created_under_missing_or_inactive_book(
    client, factory, admin_headers
):
    subject = factory.subject()
    inactive_book = factory.book(subject, is_active=False)

    missing = client.post(
        f"/api/admin/books/{uuid.uuid4()}/modules",
        json={"title": "Orphan"},
        headers=admin_headers,
    )
    inactive = client.post(
        f"/api/admin/books/{inactive_book.id}/modules",
        json={"title": "Hidden"},
        headers=admin_headers,
    )

    assert missing.status_code == 404
    assert inactive.status_code == 400


def test_student_cannot_create_modules(client, factory, student_headers):
    book = factory.book(factory.subject())
    response = client.post(
        f"/api/admin/books/{book.id}/modules",
        json={"title": "Module"},
        headers=student_headers,
    )
    assert response.status_code == 403


def test_each_book_lists_only_its_own_published_modules_in_order(client, factory):
    subject = factory.subject()
    book_1 = factory.book(subject, name="Book 1", display_order=1)
    book_2 = factory.book(subject, name="Book 2", display_order=2)
    factory.module(book_1, title="Motion", display_order=2)
    factory.module(book_1, title="Basic Concepts", display_order=1)
    factory.module(book_1, title="Draft", display_order=3, is_published=False)
    factory.module(book_2, title="Advanced Motion", display_order=1)

    response = client.get(f"/api/books/{book_1.id}/modules")

    assert response.status_code == 200
    assert [module["title"] for module in response.json()] == [
        "Basic Concepts",
        "Motion",
    ]
    assert all(module["book_id"] == str(book_1.id) for module in response.json())


def test_module_of_another_book_cannot_be_opened_by_changing_the_url(client, factory):
    subject = factory.subject()
    book_1, book_2 = factory.book(subject), factory.book(subject, name="Book 2")
    module_of_book_2 = factory.module(book_2)

    wrong = client.get(f"/api/books/{book_1.id}/modules/{module_of_book_2.id}")
    right = client.get(f"/api/books/{book_2.id}/modules/{module_of_book_2.id}")

    assert wrong.status_code == 404
    assert right.status_code == 200


def test_draft_module_is_hidden_from_public(client, factory):
    book = factory.book(factory.subject())
    draft = factory.module(book, is_published=False)
    assert client.get(f"/api/books/{book.id}/modules/{draft.id}").status_code == 404


def test_unpublish_module_hides_it(client, factory, admin_headers):
    book = factory.book(factory.subject())
    module = factory.module(book)

    response = client.delete(f"/api/admin/modules/{module.id}", headers=admin_headers)

    assert response.status_code == 200
    assert client.get(f"/api/books/{book.id}/modules").json() == []
    admin_view = client.get(f"/api/admin/modules/{module.id}", headers=admin_headers)
    assert admin_view.json()["is_published"] is False


def test_module_under_inactive_book_cannot_be_published(client, factory, admin_headers):
    book = factory.book(factory.subject(), is_active=False)
    module = factory.module(book, is_published=False)

    response = client.put(
        f"/api/admin/modules/{module.id}",
        json={"is_published": True},
        headers=admin_headers,
    )

    assert response.status_code == 400


def test_admin_sees_draft_modules_of_a_book(client, factory, admin_headers):
    book = factory.book(factory.subject())
    factory.module(book, title="Draft", is_published=False)

    response = client.get(f"/api/admin/books/{book.id}/modules", headers=admin_headers)

    assert [module["title"] for module in response.json()] == ["Draft"]
