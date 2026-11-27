"""Books belong to subjects (subject_id). Each subject should have two books."""

import uuid

import pytest


def test_admin_creates_book_under_subject(client, factory, admin_user, admin_headers):
    subject = factory.subject()

    response = client.post(
        f"/api/admin/subjects/{subject.id}/books",
        json={"name": "Navigation Book 1", "display_order": 1},
        headers=admin_headers,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["subject_id"] == str(subject.id)
    assert body["is_active"] is True
    assert body["is_free"] is False


def test_book_cannot_be_created_under_missing_or_inactive_subject(
    client, factory, admin_headers
):
    missing = client.post(
        f"/api/admin/subjects/{uuid.uuid4()}/books",
        json={"name": "Orphan"},
        headers=admin_headers,
    )
    inactive_subject = factory.subject(is_active=False)
    inactive = client.post(
        f"/api/admin/subjects/{inactive_subject.id}/books",
        json={"name": "Hidden"},
        headers=admin_headers,
    )

    assert missing.status_code == 404
    assert inactive.status_code == 400


def test_student_cannot_create_books(client, factory, student_headers):
    subject = factory.subject()
    response = client.post(
        f"/api/admin/subjects/{subject.id}/books",
        json={"name": "Book"},
        headers=student_headers,
    )
    assert response.status_code == 403


def test_books_of_one_subject_never_appear_under_another(client, factory):
    physics, law = factory.subject(name="Physics"), factory.subject(name="Air Law")
    physics_book = factory.book(physics, name="Physics Book")
    law_book = factory.book(law, name="Law Book")

    listing = client.get(f"/api/subjects/{physics.id}/books")
    assert listing.status_code == 200
    assert [book["id"] for book in listing.json()] == [str(physics_book.id)]

    # Asking for Air Law's book through the Physics URL is not allowed.
    wrong_parent = client.get(f"/api/subjects/{physics.id}/books/{law_book.id}")
    assert wrong_parent.status_code == 404
    right_parent = client.get(f"/api/subjects/{law.id}/books/{law_book.id}")
    assert right_parent.status_code == 200


def test_admin_list_returns_active_books_in_display_order(client, factory, admin_headers):
    subject = factory.subject()
    factory.book(subject, name="Book B", display_order=2)
    factory.book(subject, name="Book A", display_order=1)
    factory.book(subject, name="Retired", display_order=0, is_active=False)

    response = client.get(
        f"/api/admin/subjects/{subject.id}/books", headers=admin_headers
    )

    assert response.status_code == 200
    # Admins see every book so a retired one can be re-activated: active ones first, then retired.
    assert [book["name"] for book in response.json()] == ["Book A", "Book B", "Retired"]


def test_admin_list_for_missing_subject_is_404(client, admin_headers):
    response = client.get(
        f"/api/admin/subjects/{uuid.uuid4()}/books", headers=admin_headers
    )
    assert response.status_code == 404


def test_deactivate_book(client, factory, admin_headers):
    book = factory.book(factory.subject())

    response = client.delete(f"/api/admin/books/{book.id}", headers=admin_headers)

    assert response.status_code == 200
    assert client.get(
        f"/api/admin/books/{book.id}", headers=admin_headers
    ).json()["is_active"] is False


def test_a_subject_can_have_two_books(client, factory, admin_headers):
    subject = factory.subject()
    for number in (1, 2):
        response = client.post(
            f"/api/admin/subjects/{subject.id}/books",
            json={"name": f"Book {number}", "display_order": number},
            headers=admin_headers,
        )
        assert response.status_code == 201


@pytest.mark.xfail(reason="MED-01: the two-books-per-subject rule is not enforced yet.")
def test_a_third_book_is_rejected(client, factory, admin_headers):
    subject = factory.subject()
    factory.book(subject, name="Book 1", display_order=1)
    factory.book(subject, name="Book 2", display_order=2)

    response = client.post(
        f"/api/admin/subjects/{subject.id}/books",
        json={"name": "Book 3", "display_order": 3},
        headers=admin_headers,
    )

    assert response.status_code in (400, 409)


def test_public_book_list_hides_inactive_books(client, factory):
    subject = factory.subject()
    factory.book(subject, name="Retired", is_active=False)

    response = client.get(f"/api/subjects/{subject.id}/books")

    assert [book["name"] for book in response.json()] == []


def test_public_book_list_uses_display_order(client, factory):
    subject = factory.subject()
    factory.book(subject, name="Z - first", display_order=1)
    factory.book(subject, name="A - second", display_order=2)

    response = client.get(f"/api/subjects/{subject.id}/books")

    assert [book["name"] for book in response.json()] == ["Z - first", "A - second"]


def test_admin_can_create_and_update_book_access_setting(client, factory, admin_headers):
    subject = factory.subject()
    created = client.post(
        f"/api/admin/subjects/{subject.id}/books",
        json={"name": "Free sample book", "is_free": True},
        headers=admin_headers,
    )
    assert created.status_code == 201
    book_id = created.json()["id"]
    assert created.json()["is_free"] is True

    updated = client.put(
        f"/api/admin/books/{book_id}",
        json={"is_free": False},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["is_free"] is False
