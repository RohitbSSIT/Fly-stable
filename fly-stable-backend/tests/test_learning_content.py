"""Module content blocks and study materials, including access control."""

import pytest
from sqlalchemy import select

from app.models import StudyMaterial


@pytest.fixture
def published_module(factory):
    # A chapter is free only in a free book (a paid book locks all of its chapters).
    return factory.module(factory.book(factory.subject(), is_free=True), is_free=True)


# ---------------------------------------------------------
# Content blocks
# ---------------------------------------------------------

def test_published_blocks_are_listed_in_display_order(client, factory, published_module):
    factory.content_block(published_module, title="Second", display_order=2)
    factory.content_block(published_module, title="First", display_order=1)
    factory.content_block(published_module, title="Draft", display_order=3,
                          is_published=False)

    response = client.get(f"/api/modules/{published_module.id}/content-blocks")

    assert response.status_code == 200
    assert [block["title"] for block in response.json()] == ["First", "Second"]


def test_blocks_of_a_draft_module_are_hidden(client, factory):
    draft = factory.module(factory.book(factory.subject()), is_published=False)
    block = factory.content_block(draft)

    assert client.get(f"/api/modules/{draft.id}/content-blocks").status_code == 404
    assert client.get(f"/api/content-blocks/{block.id}").status_code == 404


def test_admin_creates_table_content_block(client, published_module, admin_headers):
    response = client.post(
        f"/api/admin/modules/{published_module.id}/content-blocks",
        json={"content_type": "table", "title": "Speeds",
              "table_data": {"columns": ["Vs", "Vr"], "rows": [[55, 65]]},
              "is_published": True},
        headers=admin_headers,
    )

    assert response.status_code == 201
    assert response.json()["table_data"]["rows"] == [[55, 65]]


def test_unknown_content_type_is_rejected(client, published_module, admin_headers):
    response = client.post(
        f"/api/admin/modules/{published_module.id}/content-blocks",
        json={"content_type": "hologram"},
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_student_cannot_create_content_blocks(client, published_module, student_headers):
    response = client.post(
        f"/api/admin/modules/{published_module.id}/content-blocks",
        json={"content_type": "text", "content_text": "x"},
        headers=student_headers,
    )
    assert response.status_code == 403


# ---------------------------------------------------------
# Study materials
# ---------------------------------------------------------

def test_published_study_materials_are_listed(client, factory, published_module):
    factory.study_material(published_module, title="Notes", display_order=1)
    factory.study_material(published_module, title="Draft", is_published=False)

    response = client.get(f"/api/modules/{published_module.id}/study-materials")

    assert response.status_code == 200
    assert [item["title"] for item in response.json()] == ["Notes"]


def test_admin_creates_study_material(
    client, db_session, published_module, admin_user, admin_headers
):
    response = client.post(
        f"/api/admin/modules/{published_module.id}/study-materials",
        json={"module_id": str(published_module.id), "title": "Weather PDF",
              "content_type": "pdf", "file_url": "https://files.example.com/w.pdf",
              "is_published": True},
        headers=admin_headers,
    )

    assert response.status_code == 201
    saved = db_session.scalar(
        select(StudyMaterial).where(StudyMaterial.title == "Weather PDF")
    )
    assert saved.module_id == published_module.id
    assert saved.created_by == admin_user.id


def test_admin_deletes_study_material(client, factory, published_module, admin_headers):
    material = factory.study_material(published_module)

    response = client.delete(
        f"/api/admin/study-materials/{material.id}", headers=admin_headers
    )

    assert response.status_code in (200, 204)
    assert client.get(f"/api/study-materials/{material.id}").status_code == 404


# ---------------------------------------------------------
# Access control for paid modules (HIGH-01)
# ---------------------------------------------------------

@pytest.fixture
def paid_module(factory):
    module = factory.module(factory.book(factory.subject()), is_free=False)
    factory.content_block(module)
    factory.study_material(module)
    return module


def test_anonymous_user_cannot_read_paid_content_blocks(client, paid_module):
    response = client.get(f"/api/modules/{paid_module.id}/content-blocks")
    assert response.status_code in (401, 403)


def test_anonymous_user_cannot_read_paid_study_materials(client, paid_module):
    response = client.get(f"/api/modules/{paid_module.id}/study-materials")
    assert response.status_code in (401, 403)


def test_student_without_entitlement_cannot_read_paid_content(
    client, paid_module, student_headers
):
    response = client.get(
        f"/api/modules/{paid_module.id}/content-blocks", headers=student_headers
    )
    assert response.status_code == 403


def test_free_module_content_is_available_to_a_student(
    client, factory, published_module, student_headers
):
    factory.content_block(published_module)
    response = client.get(
        f"/api/modules/{published_module.id}/content-blocks", headers=student_headers
    )
    assert response.status_code == 200
    assert len(response.json()) == 1
