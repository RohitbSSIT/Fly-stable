"""Mock exams, exam attempts, saved answers and scoring."""

import uuid
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.timezone import IST
from app.models import ExamAnswer

ATTEMPTS_URL = "/api/student/exam-attempts"


@pytest.fixture
def exam_setup(factory, student_user, other_student):
    """A published (paid) exam with two questions. Correct answers: q1 = B, q2 = C.

    Paid exams open with an active plan or an entitlement (Free/Paid access rules): both test
    students get the subject, as a purchase would grant it.
    """
    subject = factory.subject()
    module = factory.module(factory.book(subject))
    q1 = factory.question(module, correct="B")
    q2 = factory.question(module, correct="C", question_text="Second question?")
    exam = factory.exam(subject, questions=[q1, q2])
    for student in (student_user, other_student):
        factory.entitlement(student, item_type="subject", item_id=subject.id)
    return {
        "subject": subject,
        "module": module,
        "exam": exam,
        "q1": q1,
        "q2": q2,
        "q1_options": factory.options(q1),
        "q2_options": factory.options(q2),
    }


def start(client, headers, exam):
    return client.post(f"{ATTEMPTS_URL}/", json={"exam_id": str(exam.id)}, headers=headers)


# ---------------------------------------------------------
# Admin exam configuration
# ---------------------------------------------------------

def test_admin_creates_mock_exam(client, factory, admin_headers):
    subject = factory.subject()
    response = client.post(
        "/api/mock-exams",
        json={"subject_id": str(subject.id), "title": "Mock 1", "duration_minutes": 60,
              "total_questions": 50, "passing_percentage": "70.00"},
        headers=admin_headers,
    )

    assert response.status_code == 201
    assert response.json()["is_published"] is False


@pytest.mark.parametrize(
    "overrides",
    [{"duration_minutes": 0}, {"total_questions": 0}, {"passing_percentage": "101"}],
    ids=["zero-duration", "zero-questions", "over-100-percent"],
)
def test_mock_exam_validation(client, factory, admin_headers, overrides):
    subject = factory.subject()
    payload = {"subject_id": str(subject.id), "title": "Mock", "duration_minutes": 60,
               "total_questions": 10, "passing_percentage": "50"} | overrides
    response = client.post("/api/mock-exams", json=payload, headers=admin_headers)
    assert response.status_code == 422


def test_question_cannot_be_added_to_the_same_exam_twice(
    client, exam_setup, admin_headers
):
    response = client.post(
        "/api/mock-exam-questions",
        json={"exam_id": str(exam_setup["exam"].id),
              "question_id": str(exam_setup["q1"].id)},
        headers=admin_headers,
    )
    assert response.status_code == 409


# ---------------------------------------------------------
# Starting attempts
# ---------------------------------------------------------

def test_paid_exam_needs_access_and_free_exam_does_not(client, factory, student_headers):
    subject = factory.subject()  # the student has no plan and no entitlement for it
    question = factory.question(factory.module(factory.book(subject)), correct="A")
    paid = factory.exam(subject, questions=[question])
    free = factory.exam(subject, questions=[question], title="Free sample", is_free=True)

    denied = start(client, student_headers, paid)
    assert denied.status_code == 403
    assert denied.json()["detail"] == "This content needs an active subscription."
    assert start(client, student_headers, free).status_code == 201


def test_student_starts_attempt_for_published_exam(
    client, exam_setup, student_user, student_headers
):
    response = start(client, student_headers, exam_setup["exam"])

    assert response.status_code == 201
    body = response.json()
    assert body["student_id"] == str(student_user.id)
    assert body["status"] == "in_progress"
    assert body["score"] is None


def test_starting_again_returns_the_same_open_attempt(client, exam_setup, student_headers):
    first = start(client, student_headers, exam_setup["exam"]).json()
    second = start(client, student_headers, exam_setup["exam"]).json()
    assert first["id"] == second["id"]


def test_unknown_exam_cannot_be_started(client, student_headers):
    response = client.post(
        f"{ATTEMPTS_URL}/", json={"exam_id": str(uuid.uuid4())}, headers=student_headers
    )
    assert response.status_code == 404


def test_admin_cannot_start_attempts(client, exam_setup, admin_headers):
    assert start(client, admin_headers, exam_setup["exam"]).status_code == 403


def test_draft_exam_cannot_be_started(client, factory, exam_setup, student_headers):
    draft = factory.exam(exam_setup["subject"], is_published=False)
    response = start(client, student_headers, draft)
    assert response.status_code in (400, 403, 404)


@pytest.mark.xfail(reason="HIGH-03: the mock_attempt limit is not enforced.")
def test_attempt_limit_is_enforced(client, factory, exam_setup, student_user, student_headers):
    exam = exam_setup["exam"]  # mock_attempt = 1
    factory.attempt(exam, student_user, status="completed",
                    submitted_at=datetime.now(IST))
    response = start(client, student_headers, exam)
    assert response.status_code in (400, 403, 409)


# ---------------------------------------------------------
# Ownership
# ---------------------------------------------------------

def test_attempts_belong_to_their_student(
    client, factory, exam_setup, student_user, other_student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user)

    assert client.get(
        f"{ATTEMPTS_URL}/{attempt.id}", headers=other_student_headers
    ).status_code == 404
    assert client.get(f"{ATTEMPTS_URL}/", headers=other_student_headers).json() == []
    assert client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers", json=[], headers=other_student_headers
    ).status_code == 404


# ---------------------------------------------------------
# Saving answers
# ---------------------------------------------------------

def test_answers_are_saved_per_attempt_and_updated_not_duplicated(
    client, db_session, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user)
    q1, options = exam_setup["q1"], exam_setup["q1_options"]
    url = f"{ATTEMPTS_URL}/{attempt.id}/answers"

    first = client.put(
        url, json=[{"question_id": str(q1.id), "selected_option_id": str(options["A"].id)}],
        headers=student_headers,
    )
    second = client.put(
        url, json=[{"question_id": str(q1.id), "selected_option_id": str(options["B"].id)}],
        headers=student_headers,
    )

    assert first.status_code == 200 and second.status_code == 200
    rows = db_session.scalars(
        select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id)
    ).all()
    assert len(rows) == 1
    assert rows[0].selected_option_id == options["B"].id


def test_saved_answers_do_not_reveal_correctness(
    client, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user)
    q1, options = exam_setup["q1"], exam_setup["q1_options"]
    client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers",
        json=[{"question_id": str(q1.id), "selected_option_id": str(options["B"].id)}],
        headers=student_headers,
    )

    response = client.get(f"{ATTEMPTS_URL}/{attempt.id}/answers", headers=student_headers)

    assert response.status_code == 200
    answer = response.json()["answers"][0]
    assert "is_correct" not in answer
    assert "explanation" not in answer


def test_answers_cannot_change_after_submission(
    client, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user, status="completed")
    q1, options = exam_setup["q1"], exam_setup["q1_options"]

    response = client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers",
        json=[{"question_id": str(q1.id), "selected_option_id": str(options["A"].id)}],
        headers=student_headers,
    )

    assert response.status_code == 409


def test_completed_attempt_cannot_be_submitted_again(
    client, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user, status="completed")
    response = client.post(
        f"{ATTEMPTS_URL}/{attempt.id}/submit", json={"answers": {}}, headers=student_headers
    )
    assert response.status_code == 409


def test_answer_for_question_outside_the_exam_is_rejected(
    client, factory, exam_setup, student_user, student_headers
):
    outside = factory.question(exam_setup["module"], question_text="Not in exam")
    outside_option = factory.options(outside)["A"]
    attempt = factory.attempt(exam_setup["exam"], student_user)

    response = client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers",
        json=[{"question_id": str(outside.id),
               "selected_option_id": str(outside_option.id)}],
        headers=student_headers,
    )

    assert response.status_code in (400, 422)


def test_option_from_another_question_is_rejected(
    client, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user)
    response = client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers",
        json=[{"question_id": str(exam_setup["q1"].id),
               "selected_option_id": str(exam_setup["q2_options"]["C"].id)}],
        headers=student_headers,
    )
    assert response.status_code in (400, 422)


def test_answers_are_rejected_after_time_is_up(
    client, factory, exam_setup, student_user, student_headers
):
    exam = exam_setup["exam"]  # 30 minutes
    attempt = factory.attempt(
        exam, student_user, started_at=datetime.now(IST) - timedelta(minutes=45)
    )
    q1, options = exam_setup["q1"], exam_setup["q1_options"]

    response = client.put(
        f"{ATTEMPTS_URL}/{attempt.id}/answers",
        json=[{"question_id": str(q1.id), "selected_option_id": str(options["B"].id)}],
        headers=student_headers,
    )

    assert response.status_code in (400, 409)


# ---------------------------------------------------------
# Submission and scoring (HIGH-02)
# ---------------------------------------------------------

def test_submit_scores_on_the_server_and_saves_the_result(
    client, db_session, factory, exam_setup, student_user, student_headers
):
    attempt = factory.attempt(exam_setup["exam"], student_user)
    answers = {
        str(exam_setup["q1"].id): str(exam_setup["q1_options"]["B"].id),  # correct
        str(exam_setup["q2"].id): str(exam_setup["q2_options"]["A"].id),  # wrong
    }

    response = client.post(
        f"{ATTEMPTS_URL}/{attempt.id}/submit", json={"answers": answers},
        headers=student_headers,
    )

    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "completed"
    assert result["score"] == 1
    assert float(result["percentage"]) == 50.0
    assert result["is_passed"] is True  # passing percentage is 50
    assert result["submitted_at"] is not None

    stored = db_session.scalars(
        select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id)
    ).all()
    assert sorted(answer.is_correct for answer in stored) == [False, True]


def test_second_submit_is_rejected(client, factory, exam_setup, student_user, student_headers):
    attempt = factory.attempt(exam_setup["exam"], student_user)
    url = f"{ATTEMPTS_URL}/{attempt.id}/submit"

    assert client.post(url, json={"answers": {}}, headers=student_headers).status_code == 200
    assert client.post(url, json={"answers": {}}, headers=student_headers).status_code == 409


@pytest.mark.xfail(reason="MED-03: students have no endpoint to list published mock exams.")
def test_student_can_list_published_exams_only(client, factory, exam_setup, student_headers):
    factory.exam(exam_setup["subject"], title="Draft exam", is_published=False)

    response = client.get("/api/mock-exams", headers=student_headers)

    assert response.status_code == 200
    assert [exam["title"] for exam in response.json()] == ["Navigation Mock 1"]
