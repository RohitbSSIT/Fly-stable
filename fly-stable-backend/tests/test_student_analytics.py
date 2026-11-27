from datetime import datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.core.timezone import IST
from app.main import app
from app.models import (
    ExamAnswer,
    MockExamAttempt,
    MockExamAttemptQuestion,
    PracticeAnswer,
    PsychometricAssessment,
    PsychometricAttempt,
    PsychometricResult,
    StudyProgress,
)


BASE = "/api/analytics"
VIEWS = ("overview", "score-progression", "skill-blueprint", "mission-readiness", "error-taxonomy", "filters", "export")


@pytest.mark.parametrize("view", VIEWS)
def test_analytics_requires_authentication(view):
    assert TestClient(app).get(f"{BASE}/{view}").status_code == 401


@pytest.fixture
def analytics_history(db_session, factory, student_user, other_student):
    day = datetime(2025, 11, 24, 10, tzinfo=IST)
    navigation = factory.subject(name="Navigation")
    weather = factory.subject(name="Weather")
    charts = factory.module(factory.book(navigation), title="Charts")
    clouds = factory.module(factory.book(weather), title="Clouds")
    chart_question = factory.question(charts)
    cloud_question = factory.question(clouds)
    options = factory.options(chart_question)
    exam = factory.exam(navigation)
    legacy = factory.attempt(
        exam, student_user, status="completed", score=1, percentage=Decimal("25.00"),
        started_at=day, submitted_at=day + timedelta(minutes=6),
    )
    subject_mock = MockExamAttempt(
        student_id=student_user.id, subject_id=navigation.id, total_questions=2,
        duration_minutes=30, started_at=day + timedelta(days=1), expires_at=day + timedelta(days=1, minutes=30),
        submitted_at=day + timedelta(days=1, minutes=12), status="submitted", correct_answers=0,
        incorrect_answers=1, unanswered_questions=1, percentage=Decimal("0"), time_taken_seconds=720,
    )
    psychometric = PsychometricAssessment(title="Physics skills", assessment_type="physics", duration_minutes=30)
    db_session.add_all([subject_mock, psychometric])
    db_session.flush()
    psych_attempt = PsychometricAttempt(
        assessment_id=psychometric.id, student_id=student_user.id, duration_minutes=30,
        status="submitted", question_ids=[], started_at=day + timedelta(days=2), submitted_at=day + timedelta(days=2),
    )
    db_session.add(psych_attempt)
    db_session.flush()
    db_session.add_all([
        ExamAnswer(attempt_id=legacy.id, question_id=chart_question.id, selected_option_id=options["A"].id,
                   is_correct=False, answered_at=day, time_taken_seconds=30),
        ExamAnswer(attempt_id=legacy.id, question_id=chart_question.id, selected_option_id=options["B"].id,
                   is_correct=True, answered_at=day + timedelta(minutes=1), time_taken_seconds=60),
        MockExamAttemptQuestion(attempt_id=subject_mock.id, question_id=chart_question.id, question_order=1,
                                selected_option_id=options["A"].id, is_correct=False),
        MockExamAttemptQuestion(attempt_id=subject_mock.id, question_id=cloud_question.id, question_order=2,
                                is_correct=False),
        PracticeAnswer(user_id=student_user.id, question_id=chart_question.id, is_correct=True, answered_at=day),
        PracticeAnswer(user_id=student_user.id, question_id=cloud_question.id, is_correct=False, answered_at=day),
        PracticeAnswer(user_id=other_student.id, question_id=chart_question.id, is_correct=False, answered_at=day),
        StudyProgress(user_id=student_user.id, module_id=charts.id, status="completed", completed_at=day),
        PsychometricResult(attempt_id=psych_attempt.id, status="completed", score=8, max_score=10,
                           report={"private_report": "secret"}),
    ])
    db_session.flush()
    return navigation, charts, legacy, psych_attempt


def test_analytics_performance(client, student_headers, analytics_history, monkeypatch):
    from app.core.config import settings

    navigation, charts, _, _ = analytics_history
    monkeypatch.setattr(settings, "ANALYTICS_PROFICIENCY_TARGET", 60)

    overview = client.get(f"{BASE}/overview", headers=student_headers).json()
    assert overview["overall_proficiency"] == 50
    assert overview["average_time_per_question_seconds"] == 60
    assert overview["total_practice_hours"] == 0.3
    assert overview["completed_modules"] == 1
    assert overview["critical_weak_points"][0]["subject_name"] == "Weather"
    assert [row["accuracy"] for row in overview["performance_trends"]] == [0, 66.67]

    blueprint = client.get(f"{BASE}/skill-blueprint", headers=student_headers).json()
    assert blueprint["highest_proficiency"]["subject_id"] == str(navigation.id)
    assert blueprint["highest_proficiency"]["proficiency"] == 66.67
    assert blueprint["lowest_proficiency"]["proficiency"] == 0

    readiness = client.get(f"{BASE}/mission-readiness", headers=student_headers).json()
    assert readiness["standard"] == "internal"
    criteria = {criterion["key"]: criterion for criterion in readiness["criteria"]}
    assert criteria["overall_proficiency"]["target"] == 60
    assert criteria["overall_proficiency"]["status"] == "warning"
    assert criteria["completed_mock_exams"]["status"] == "pass"

    errors = client.get(f"{BASE}/error-taxonomy", headers=student_headers).json()
    charts_error = next(row for row in errors if row["topic_name"] == "Charts")
    assert charts_error["diagnostic_reference"] == str(charts.id)
    assert charts_error["attempt_count"] == 3
    assert charts_error["incorrect_answer_count"] == charts_error["error_volume"] == 1
    assert charts_error["current_accuracy"] == 66.67
    assert charts_error["trend"] == "declining"


def test_analytics_scores_filters_and_export(
    client, student_headers, other_student_headers, admin_headers, analytics_history, student_user,
):
    navigation, _, legacy, psych_attempt = analytics_history
    scores = client.get(f"{BASE}/score-progression?limit=2", headers=student_headers).json()
    assert scores["total"] == 3
    assert scores["items"][0]["attempt_id"] == str(psych_attempt.id)
    assert scores["items"][0]["score_percentage"] == 80
    assert "private_report" not in scores["items"][0]
    oldest = client.get(f"{BASE}/score-progression?limit=1&offset=2", headers=student_headers).json()["items"][0]
    assert oldest["attempt_id"] == str(legacy.id)
    assert oldest["obtained_score"] == 1
    assert oldest["total_marks"] == 4

    params = {"subject_id": str(navigation.id), "start_date": "2025-11-24", "end_date": "2025-11-24"}
    filtered = client.get(f"{BASE}/overview", headers=student_headers, params=params).json()
    assert filtered["overall_proficiency"] == 100
    scores = client.get(f"{BASE}/score-progression", headers=student_headers, params={**params, "exam_type": "legacy"}).json()
    assert scores["total"] == 1
    filters = client.get(f"{BASE}/filters", headers=student_headers, params={"assessment_type": "practice"}).json()
    assert {row["name"] for row in filters["subjects"]} == {"Navigation", "Weather"}
    assert client.get(f"{BASE}/overview?start_date=2025-11-25&end_date=2025-11-24", headers=student_headers).status_code == 422

    export = client.get(f"{BASE}/export", headers=other_student_headers, params={"student_id": str(student_user.id)})
    assert export.status_code == 200
    assert "attachment" in export.headers["content-disposition"]
    assert export.json()["overview"]["overall_proficiency"] == 0
    assert export.json()["score_progression"]["total"] == 0
    assert client.get(f"{BASE}/export", headers=admin_headers).status_code == 403


def test_analytics_export_with_history_and_no_cross_student_data(
    client, student_headers, other_student_headers, analytics_history,
):
    # HIGH-01: the export of a student with history used to fail (UUIDs and dates are now JSON-encoded).
    navigation, charts, legacy, _ = analytics_history
    export = client.get(f"{BASE}/export", headers=student_headers)
    assert export.status_code == 200
    data = export.json()
    assert data["overview"]["overall_proficiency"] == 50
    assert {row["subject_id"] for row in data["skill_blueprint"]["subjects"]} >= {str(navigation.id)}
    assert any(item["attempt_id"] == str(legacy.id) for item in data["score_progression"]["items"])
    # MED-02: answers are read per student; the other student only sees their own single practice answer.
    other = client.get(f"{BASE}/skill-blueprint", headers=other_student_headers).json()
    assert [(row["subject_id"], row["proficiency"]) for row in other["subjects"]] == [(str(navigation.id), 0)]
    assert client.get(f"{BASE}/error-taxonomy", headers=other_student_headers).json()[0]["attempt_count"] == 1
