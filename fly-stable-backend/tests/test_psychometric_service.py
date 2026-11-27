from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_admin_user, get_current_student_user, get_db
from app.core.database import Base
from app.main import app
from app.models.psychometric_answer import PsychometricAnswer
from app.models.psychometric_assessment import PsychometricAssessment
from app.models.psychometric_attempt import PsychometricAttempt
from app.models.psychometric_question import PsychometricQuestion
from app.models.psychometric_result import PsychometricResult
from app.schemas.psychometric import (
    AnswerInput,
    AssessmentCreate,
    AssessmentUpdate,
    ProviderResultWebhook,
    QuestionCreate,
    PsychometricOption,
)
from app.services import psychometric_service as service
from app.services.psychometric_service import PsychometricServiceError


@pytest.fixture
def psychometric_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    tables = [
        PsychometricAssessment.__table__,
        PsychometricQuestion.__table__,
        PsychometricAttempt.__table__,
        PsychometricAnswer.__table__,
        PsychometricResult.__table__,
    ]
    Base.metadata.create_all(engine, tables=tables)
    with Session(engine) as db:
        yield db
    engine.dispose()


def _create_assessment(db: Session, assessment_type: str, provider_key: str | None = None):
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Practice Assessment",
            assessment_type=assessment_type,
            duration_minutes=30,
            provider_key=provider_key,
        ),
        admin,
        db,
    )
    question = service.create_question(
        assessment.id,
        QuestionCreate(
            prompt="Choose one.",
            options=[
                PsychometricOption(key="A", text="First"),
                PsychometricOption(key="B", text="Second"),
            ],
            correct_option_key="A" if assessment_type != "personality" else None,
            question_order=0,
        ),
        db,
    )
    publish = {"is_published": True}
    if assessment_type == "personality" and provider_key is None:
        publish["scoring_rules"] = {
            "option_scores": {question.id: {"A": {"configured_dimension": 3}, "B": {"configured_dimension": 1}}},
            "overall_weights": {"configured_dimension": 2},
        }
    service.update_assessment(assessment.id, AssessmentUpdate.model_validate(publish), db)
    return SimpleNamespace(id=uuid4()), assessment, question


def test_physics_attempt_scores_and_enforces_ownership(psychometric_db: Session) -> None:
    student, assessment, question = _create_assessment(psychometric_db, "physics")
    attempt = service.start_attempt(assessment.id, student, psychometric_db)
    service.save_answers(
        attempt.id,
        student.id,
        [AnswerInput(question_id=question.id, selected_option_key="A")],
        psychometric_db,
    )
    submitted, result = service.submit_attempt(attempt.id, student.id, psychometric_db)

    assert submitted.status == "submitted"
    assert (result.status, result.score, result.max_score) == ("completed", 1, 1)
    assert result.report == {
        "correct_answers": 1,
        "incorrect_answers": 0,
        "unanswered_questions": 0,
        "total_questions": 1,
        "percentage": "100.00",
        "score_type": "raw",
    }
    with pytest.raises(PsychometricServiceError) as error:
        service.get_attempt(attempt.id, uuid4(), psychometric_db)
    assert error.value.status_code == 404


def test_personality_attempt_waits_for_matching_provider_result(
    psychometric_db: Session,
) -> None:
    student, assessment, _ = _create_assessment(
        psychometric_db, "personality", provider_key="provider"
    )
    attempt = service.start_attempt(assessment.id, student, psychometric_db)
    _, pending = service.submit_attempt(attempt.id, student.id, psychometric_db)
    assert pending.status == "pending"
    assert pending.score is None

    completed = service.process_provider_result(
        ProviderResultWebhook(
            attempt_id=attempt.id,
            provider_key="provider",
            provider_result_id="result-1",
            score=8,
            max_score=10,
            report={"summary": "Provider result"},
        ),
        psychometric_db,
    )
    assert (completed.status, completed.score, completed.max_score) == (
        "completed",
        8,
        10,
    )
    repeated = service.process_provider_result(
        ProviderResultWebhook(
            attempt_id=attempt.id,
            provider_key="provider",
            provider_result_id="result-1",
            score=8,
            max_score=10,
            report={"summary": "Provider result"},
        ),
        psychometric_db,
    )
    assert repeated.id == completed.id


def test_admin_question_accepts_existing_question_form_payload(
    psychometric_db: Session,
) -> None:
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Aptitude",
            assessment_type="mathematics",
            duration_minutes=30,
        ),
        admin,
        psychometric_db,
    )

    question = service.create_question(
        assessment.id,
        QuestionCreate.model_validate(
            {
                "question_text": "What is 2 + 2?",
                "options": [
                    {"option_text": "4", "is_correct": True},
                    {"option_text": "5", "is_correct": False},
                ],
            }
        ),
        psychometric_db,
    )

    assert question.prompt == "What is 2 + 2?"
    assert question.options == [{"key": "A", "text": "4"}, {"key": "B", "text": "5"}]
    assert question.correct_option_key == "A"
    assert question.question_order == 0


def test_admin_question_rejects_personality_correct_option(
    psychometric_db: Session,
) -> None:
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Personality",
            assessment_type="personality",
            duration_minutes=30,
        ),
        admin,
        psychometric_db,
    )

    with pytest.raises(PsychometricServiceError, match="option scoring rules") as error:
        service.create_question(
            assessment.id,
            QuestionCreate.model_validate({
                "question_text": "I like teamwork.",
                "options": [{"option_text": "Agree", "is_correct": True}, {"option_text": "Disagree"}],
            }),
            psychometric_db,
        )
    assert error.value.status_code == 422


def test_personality_attempt_uses_configured_dimension_scores(
    psychometric_db: Session,
) -> None:
    student, assessment, question = _create_assessment(
        psychometric_db, "personality"
    )
    attempt = service.start_attempt(assessment.id, student, psychometric_db)
    service.save_answers(
        attempt.id,
        student.id,
        [AnswerInput(question_id=question.id, selected_option_key="A")],
        psychometric_db,
    )
    _, result = service.submit_attempt(attempt.id, student.id, psychometric_db)

    assert result.status == "completed"
    assert (result.score, result.max_score) == (None, None)
    assert result.report == {
        "score_type": "configured_personality",
        "personality_results": {"dimension_scores": {"configured_dimension": "3"}},
        "overall_result": {"weighted_score": "6"},
    }


def test_local_personality_requires_scoring_rules_to_publish(
    psychometric_db: Session,
) -> None:
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Personality",
            assessment_type="personality",
            duration_minutes=30,
        ),
        admin,
        psychometric_db,
    )
    service.create_question(
        assessment.id,
        QuestionCreate(prompt="Choose a response.", options=[
            PsychometricOption(key="A", text="Agree"), PsychometricOption(key="B", text="Disagree"),
        ]),
        psychometric_db,
    )
    with pytest.raises(PsychometricServiceError, match="Configure Personality scoring rules") as error:
        service.update_assessment(assessment.id, AssessmentUpdate(is_published=True), psychometric_db)
    assert error.value.status_code == 409


def test_psychometric_mcq_http_flow(psychometric_db, monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: psychometric_db)
    admin = SimpleNamespace(id=uuid4())
    student = SimpleNamespace(id=uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_current_admin_user, lambda: admin)
    monkeypatch.setitem(app.dependency_overrides, get_current_student_user, lambda: student)

    client = TestClient(app)
    assessments = "/api/admin/psychometric/assessments"
    response = client.get(assessments)
    assert response.status_code == 200
    assert response.json() == []
    response = client.post(assessments, json={
        "title": "Physics", "assessment_type": "physics", "duration_minutes": 20,
    })
    assert response.status_code == 201
    assessment_id = response.json()["id"]
    questions = f"{assessments}/{assessment_id}/questions"
    payload = {
        "question_text": "What is 2 + 2?",
        "options": [{"option_text": "5"}, {"option_text": "4", "is_correct": True}],
    }
    response = client.post(questions, json=payload)
    assert response.status_code == 201
    question = response.json()
    assert question["correct_option_key"] == "B"
    assert [option["is_correct"] for option in question["options"]] == [False, True]
    question_path = f"{questions}/{question['id']}"
    assert client.put(question_path, json=payload).status_code == 200
    duplicate_options = [{"text": " FOUR "}, {"text": "four", "is_correct": True}]
    assert client.post(questions, json=payload | {"options": duplicate_options}).status_code == 422
    assert client.post(questions, json=payload | {"correct_option_key": "A"}).status_code == 422
    assert client.patch(f"{assessments}/{assessment_id}", json={"is_published": True}).status_code == 200

    response = client.post("/api/psychometric/start", json={"assessment_id": assessment_id})
    assert response.status_code == 201
    attempt = response.json()
    paper_question = attempt["questions"][0]
    assert "correct_option_key" not in paper_question
    assert all("is_correct" not in option for option in paper_question["options"])
    assert client.put(question_path, json=payload).status_code == 409
    attempt_path = f"/api/psychometric/attempts/{attempt['id']}"
    answer = {"question_id": question["id"], "selected_option_id": "B"}
    assert client.put(f"{attempt_path}/answers", json=[answer | {"selected_option_id": "Z"}]).status_code == 422
    response = client.put(f"{attempt_path}/answers", json=[answer])
    assert response.status_code == 200
    assert response.json()[0]["selected_option_key"] == "B"
    cleared = client.put(f"{attempt_path}/answers", json=[answer | {"selected_option_id": None}])
    assert cleared.status_code == 200
    assert cleared.json()[0]["selected_option_key"] is None
    assert client.put(f"{attempt_path}/answers", json=[answer]).status_code == 200
    response = client.post(f"{attempt_path}/submit")
    assert response.status_code == 200
    assert (response.json()["score"], response.json()["max_score"]) == ("1.00", "1.00")


def test_admin_can_delete_draft_question_and_assessment(
    psychometric_db: Session,
) -> None:
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Draft",
            assessment_type="physics",
            duration_minutes=30,
        ),
        admin,
        psychometric_db,
    )
    question = service.create_question(
        assessment.id,
        QuestionCreate(
            prompt="Choose one.",
            options=[
                PsychometricOption(key="A", text="First", is_correct=True),
                PsychometricOption(key="B", text="Second"),
            ],
        ),
        psychometric_db,
    )

    service.delete_question(assessment.id, question.id, psychometric_db)
    assert service.list_questions(assessment.id, psychometric_db, admin_view=True) == []

    service.delete_assessment(assessment.id, psychometric_db)
    assert psychometric_db.get(PsychometricAssessment, assessment.id) is None


def test_admin_cannot_delete_published_or_attempted_assessments_or_questions(
    psychometric_db: Session,
) -> None:
    admin = SimpleNamespace(id=uuid4())
    assessment = service.create_assessment(
        AssessmentCreate(
            title="Protected",
            assessment_type="physics",
            duration_minutes=30,
        ),
        admin,
        psychometric_db,
    )
    question = service.create_question(
        assessment.id,
        QuestionCreate(
            prompt="Choose one.",
            options=[
                PsychometricOption(key="A", text="First", is_correct=True),
                PsychometricOption(key="B", text="Second"),
            ],
        ),
        psychometric_db,
    )
    service.update_assessment(
        assessment.id, AssessmentUpdate(is_published=True), psychometric_db
    )

    for delete in (
        lambda: service.delete_assessment(assessment.id, psychometric_db),
        lambda: service.delete_question(assessment.id, question.id, psychometric_db),
    ):
        with pytest.raises(PsychometricServiceError) as error:
            delete()
        assert error.value.status_code == 409

    service.update_assessment(
        assessment.id, AssessmentUpdate(is_published=False), psychometric_db
    )
    psychometric_db.add(
        PsychometricAttempt(
            assessment_id=assessment.id,
            student_id=uuid4(),
            duration_minutes=30,
            question_ids=[str(question.id)],
            status="in_progress",
        )
    )
    psychometric_db.commit()

    for delete in (
        lambda: service.delete_assessment(assessment.id, psychometric_db),
        lambda: service.delete_question(assessment.id, question.id, psychometric_db),
    ):
        with pytest.raises(PsychometricServiceError) as error:
            delete()
        assert error.value.status_code == 409
