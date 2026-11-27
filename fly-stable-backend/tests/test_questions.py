"""MCQ questions and their A/B/C/D options (admin managed)."""

import uuid

import pytest
from sqlalchemy import select

from app.models import Question, QuestionOption


@pytest.fixture
def module(factory):
    return factory.module(factory.book(factory.subject()))


def question_payload(module, **overrides):
    return {
        "module_id": str(module.id),
        "question_text": "Which instrument shows heading?",
        "explanation": "The heading indicator shows the aircraft heading.",
        "difficulty": "medium",
    } | overrides


def test_admin_creates_question(client, module, admin_headers):
    response = client.post(
        "/api/questions", json=question_payload(module), headers=admin_headers
    )

    assert response.status_code == 201
    body = response.json()
    assert body["module_id"] == str(module.id)
    assert body["is_active"] is True


def test_question_validation(client, module, admin_headers):
    bad_difficulty = client.post(
        "/api/questions",
        json=question_payload(module, difficulty="impossible"),
        headers=admin_headers,
    )
    empty_text = client.post(
        "/api/questions",
        json=question_payload(module, question_text=""),
        headers=admin_headers,
    )

    assert bad_difficulty.status_code == 422
    assert empty_text.status_code == 422


def test_question_for_unknown_module_is_rejected(client, module, admin_headers):
    response = client.post(
        "/api/questions",
        json=question_payload(module, module_id=str(uuid.uuid4())),
        headers=admin_headers,
    )
    assert response.status_code == 400


def test_students_and_anonymous_users_cannot_manage_or_read_questions(
    client, factory, module, student_headers
):
    question = factory.question(module)

    assert client.post("/api/questions", json=question_payload(module)).status_code == 401
    assert client.post(
        "/api/questions", json=question_payload(module), headers=student_headers
    ).status_code == 403
    # Options contain is_correct, so students must not read them directly.
    assert client.get(
        f"/api/question-options?question_id={question.id}", headers=student_headers
    ).status_code == 403


def test_admin_filters_questions_by_module(client, factory, admin_headers):
    subject = factory.subject()
    book = factory.book(subject)
    module_1, module_2 = factory.module(book), factory.module(book, title="Module 2")
    factory.question(module_1)
    factory.question(module_2)

    response = client.get(f"/api/questions?module_id={module_1.id}", headers=admin_headers)

    assert response.status_code == 200
    assert [item["module_id"] for item in response.json()] == [str(module_1.id)]


def test_admin_adds_options_and_lists_them_in_order(client, factory, module, admin_headers):
    question = factory.question(module, correct="C")

    response = client.get(
        f"/api/question-options?question_id={question.id}", headers=admin_headers
    )

    assert response.status_code == 200
    options = response.json()
    assert [option["option_key"] for option in options] == ["A", "B", "C", "D"]
    assert [option["option_key"] for option in options if option["is_correct"]] == ["C"]


def test_option_key_must_be_a_to_d(client, factory, module, admin_headers):
    question = factory.question(module)
    response = client.post(
        "/api/question-options",
        json={"question_id": str(question.id), "option_text": "Fifth", "option_key": "E"},
        headers=admin_headers,
    )
    assert response.status_code == 422


@pytest.mark.xfail(reason="MED-09: with pg8000 a foreign-key error is a ProgrammingError, so it returns 500.")
def test_option_for_unknown_question_is_rejected(client, admin_headers):
    response = client.post(
        "/api/question-options",
        json={"question_id": str(uuid.uuid4()), "option_text": "A", "option_key": "A"},
        headers=admin_headers,
    )
    assert response.status_code == 400


def test_update_question_rejects_null_text(client, factory, module, admin_headers):
    question = factory.question(module)
    response = client.patch(
        f"/api/questions/{question.id}", json={"question_text": None}, headers=admin_headers
    )
    assert response.status_code == 422


def test_deleting_question_removes_its_options(
    client, db_session, factory, module, admin_headers
):
    question = factory.question(module)

    response = client.delete(f"/api/questions/{question.id}", headers=admin_headers)

    assert response.status_code == 204
    assert db_session.get(Question, question.id) is None
    remaining = db_session.scalars(
        select(QuestionOption).where(QuestionOption.question_id == question.id)
    ).all()
    assert remaining == []


@pytest.mark.xfail(reason="LOW-01: created_by/updated_by are never set for questions.")
def test_question_records_the_admin_who_created_it(
    client, module, admin_user, admin_headers
):
    response = client.post(
        "/api/questions", json=question_payload(module), headers=admin_headers
    )
    assert response.json()["created_by"] == str(admin_user.id)


@pytest.mark.xfail(reason="MED-07: duplicate option keys are allowed for one question.")
def test_duplicate_option_key_is_rejected(client, factory, module, admin_headers):
    question = factory.question(module)  # already has A, B, C, D
    response = client.post(
        "/api/question-options",
        json={"question_id": str(question.id), "option_text": "Another A",
              "option_key": "A"},
        headers=admin_headers,
    )
    assert response.status_code in (400, 409)


@pytest.mark.xfail(reason="MED-07: a question can get more than one correct option.")
def test_second_correct_option_is_rejected(client, db_session, factory, module, admin_headers):
    question = factory.question(module, correct="A")
    option_b = db_session.scalar(
        select(QuestionOption).where(
            QuestionOption.question_id == question.id, QuestionOption.option_key == "B"
        )
    )
    response = client.patch(
        f"/api/question-options/{option_b.id}", json={"is_correct": True},
        headers=admin_headers,
    )
    assert response.status_code in (400, 409)
