"""Subject endpoints: public listing, admin CRUD, validation and roles."""

import uuid

import pytest

from app.models import Subject

ADMIN_URL = "/api/admin/subjects"


def test_public_list_shows_only_active_subjects_in_display_order(client, factory):
    factory.subject(name="Meteorology", display_order=2)
    factory.subject(name="Air Law", display_order=1)
    factory.subject(name="Hidden", display_order=0, is_active=False)

    response = client.get("/api/subjects/")

    assert response.status_code == 200
    names = [subject["name"] for subject in response.json()]
    assert "Hidden" not in names
    assert names.index("Air Law") < names.index("Meteorology")


def test_public_get_hides_inactive_subject(client, factory):
    inactive = factory.subject(is_active=False)
    assert client.get(f"/api/subjects/{inactive.id}").status_code == 404
    assert client.get(f"/api/subjects/{uuid.uuid4()}").status_code == 404


def test_admin_creates_subject_and_audit_fields_are_saved(
    client, db_session, admin_user, admin_headers
):
    response = client.post(
        ADMIN_URL,
        json={"name": "  Air Navigation ", "code": "nav-101", "display_order": 3},
        headers=admin_headers,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Air Navigation"  # trimmed
    assert body["code"] == "NAV-101"  # upper-cased
    assert body["is_active"] is True

    saved = db_session.get(Subject, uuid.UUID(body["id"]))
    assert saved.created_by == admin_user.id
    assert saved.updated_by == admin_user.id


def test_duplicate_subject_code_is_rejected(client, factory, admin_headers):
    factory.subject(code="MET-01")

    response = client.post(
        ADMIN_URL, json={"name": "Meteorology", "code": "met-01"}, headers=admin_headers
    )

    assert response.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [{"code": "X-1"}, {"name": "Navigation"}, {"name": " ", "code": "NAV"},
     {"name": "Nav", "code": "NAV", "display_order": -1}],
    ids=["missing-name", "missing-code", "blank-name", "negative-order"],
)
def test_subject_validation_errors(client, admin_headers, payload):
    assert client.post(ADMIN_URL, json=payload, headers=admin_headers).status_code == 422


def test_only_admin_can_manage_subjects(client, student_headers):
    payload = {"name": "Navigation", "code": "NAV"}
    assert client.post(ADMIN_URL, json=payload).status_code == 401
    assert client.post(ADMIN_URL, json=payload, headers=student_headers).status_code == 403


def test_admin_updates_subject(client, factory, admin_headers):
    subject = factory.subject(name="Old name")

    response = client.put(
        f"{ADMIN_URL}/{subject.id}",
        json={"name": "New name"},
        headers=admin_headers,
    )

    assert response.status_code == 200
    assert response.json()["name"] == "New name"
    # Subjects carry no Free/Paid flag: access is decided per module.
    assert "is_free" not in response.json()


def test_update_with_empty_body_is_rejected(client, factory, admin_headers):
    subject = factory.subject()
    response = client.put(f"{ADMIN_URL}/{subject.id}", json={}, headers=admin_headers)
    assert response.status_code == 400


def test_deactivate_subject_hides_it_but_admin_still_sees_it(
    client, factory, admin_headers
):
    subject = factory.subject()

    response = client.delete(f"{ADMIN_URL}/{subject.id}", headers=admin_headers)
    assert response.status_code == 200

    assert client.get(f"/api/subjects/{subject.id}").status_code == 404
    admin_view = client.get(f"{ADMIN_URL}/{subject.id}", headers=admin_headers)
    assert admin_view.status_code == 200
    assert admin_view.json()["is_active"] is False

    # Deactivating twice is reported, not silently ignored.
    again = client.delete(f"{ADMIN_URL}/{subject.id}", headers=admin_headers)
    assert again.status_code == 400
