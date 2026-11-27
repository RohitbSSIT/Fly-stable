from decimal import Decimal

from sqlalchemy import func, select

from app.models.psychometric_result import PsychometricResult

ADMIN = "/api/admin/psychometric/assessments"
STUDENT = "/api/psychometric"
OPTIONS = [{"key": "A", "text": "First"}, {"key": "B", "text": "Second"}]


def test_independent_assessments_and_student_details(
    client, db_session, admin_headers, student_user, student_headers, other_student_headers,
):
    def assessment(kind, count):
        response = client.post(ADMIN, headers=admin_headers, json={
            "title": kind.title(), "assessment_type": kind, "duration_minutes": 15, "total_questions": count,
        })
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def question(assessment_id, **fields):
        response = client.post(f"{ADMIN}/{assessment_id}/questions", headers=admin_headers, json={
            "prompt": "Choose an option", "options": OPTIONS, **fields,
        })
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def update(assessment_id, changes):
        return client.patch(f"{ADMIN}/{assessment_id}", headers=admin_headers, json=changes)

    def start(assessment_id):
        response = client.post(f"{STUDENT}/start", headers=student_headers, json={"assessment_id": assessment_id})
        assert response.status_code == 201, response.text
        return response.json()

    def submit(attempt_id, answers):
        attempt_path = f"{STUDENT}/attempts/{attempt_id}"
        response = client.put(attempt_path + "/answers", headers=student_headers, json=[
            {"question_id": question_id, "selected_option_key": option_key} for question_id, option_key in answers
        ])
        assert response.status_code == 200, response.text
        result = client.post(attempt_path + "/submit", headers=student_headers)
        assert result.status_code == 200, result.text
        assert client.post(attempt_path + "/submit", headers=student_headers).json() == result.json()
        return result.json()

    assert client.get(f"{STUDENT}/assessment-types").status_code == 401
    assert client.get(f"{STUDENT}/assessment-types", headers=student_headers).json() == [
        "physics", "mathematics", "personality",
    ]
    assert client.post(ADMIN, headers=student_headers, json={
        "title": "No access", "assessment_type": "physics", "duration_minutes": 15,
    }).status_code == 403
    assert client.post(ADMIN, headers=admin_headers, json={
        "title": "Legacy", "assessment_type": "physics_math", "duration_minutes": 15,
    }).status_code == 422

    physics = assessment("PHYSICS", 3)
    math = assessment("mathematics", 1)
    personality = assessment("personality", 1)
    assert update(physics, {"is_published": True}).status_code == 409
    assert client.get(f"{STUDENT}/assessments/{physics}", headers=student_headers).status_code == 404
    assert client.get(f"{ADMIN}/{physics}", headers=admin_headers).json()["total_questions"] == 3
    first = question(physics, correct_option_key="A", marks="2.50")
    second = question(physics, correct_option_key="A", marks="1.50")
    third = question(physics, correct_option_key="B", marks="1")
    surplus = question(physics, correct_option_key="A", marks="99")
    math_question = question(math, correct_option_key="B", marks="3")
    personality_question = question(personality)
    assert update(personality, {"is_published": True}).status_code == 409
    configured_points = {"A": {"configured_dimension": "2.50"}, "B": {"configured_dimension": "-1.00"}}
    config = {"overall_weights": {"configured_dimension": "2"}}
    assert update(personality, {"scoring_rules": config | {
        "option_scores": {math_question: configured_points},
    }}).status_code == 422
    rules = config | {"option_scores": {personality_question: configured_points}}
    assert update(personality, {"scoring_rules": rules, "is_published": True}).status_code == 200
    assert update(physics, {"is_published": True}).status_code == 200
    assert update(math, {"is_published": True}).status_code == 200
    published = client.get(f"{STUDENT}/assessments?assessment_type=MATHEMATICS", headers=student_headers).json()
    assert [item["id"] for item in published] == [math]
    public = client.get(f"{STUDENT}/assessments/{personality}", headers=student_headers).json()
    assert "scoring_rules" not in public
    assert client.get(f"{ADMIN}/{personality}", headers=admin_headers).json()["scoring_rules"] == rules

    physics_attempt = start(physics)
    assert [item["id"] for item in physics_attempt["questions"]] == [first, second, third]
    assert physics_attempt["total_questions"] == 3
    for item in physics_attempt["questions"]:
        assert "correct_option_key" not in item
        assert all("is_correct" not in option for option in item["options"])
    attempt_path = f"{STUDENT}/attempts/{physics_attempt['id']}"
    assert client.get(attempt_path, headers=other_student_headers).status_code == 404
    for foreign_question in (math_question, surplus):
        assert client.put(attempt_path + "/answers", headers=student_headers, json=[
            {"question_id": foreign_question, "selected_option_key": "A"},
        ]).status_code == 422

    physics_result = submit(physics_attempt["id"], [(first, "A"), (second, "B")])
    assert physics_result["student_id"] == str(student_user.id)
    assert physics_result["assessment_id"] == physics and physics_result["attempt_date"]
    assert physics_result["completion_status"] == "completed"
    assert [physics_result[key] for key in ("correct_answers", "incorrect_answers", "unanswered_questions")] == [1, 1, 1]
    assert [Decimal(physics_result[key]) for key in ("total_marks", "marks_obtained", "percentage")] == [
        Decimal("5"), Decimal("2.5"), Decimal("50"),
    ]
    math_result = submit(start(math)["id"], [(math_question, "B")])
    assert math_result["correct_answers"] == 1 and Decimal(math_result["marks_obtained"]) == Decimal("3")

    personality_attempt = start(personality)
    assert update(personality, {"scoring_rules": rules | {
        "overall_weights": {"configured_dimension": "3"},
    }}).status_code == 409
    personality_result = submit(personality_attempt["id"], [(personality_question, "B")])
    assert personality_result["correct_answers"] is None
    assert Decimal(personality_result["personality_results"]["dimension_scores"]["configured_dimension"]) == -1
    assert Decimal(personality_result["overall_result"]["weighted_score"]) == -2

    for kind, result in (("physics", physics_result), ("mathematics", math_result), ("personality", personality_result)):
        history = client.get(f"{STUDENT}/history?assessment_type={kind}", headers=student_headers).json()
        assert [entry["result"]["id"] for entry in history] == [result["id"]]
        result_url = f"{STUDENT}/results/{result['id']}"
        assert client.get(result_url, headers=other_student_headers).status_code == 404
        assert client.get(f"{result_url}?assessment_type={kind}", headers=student_headers).json() == result
    assert client.get(
        f"{STUDENT}/results/{physics_result['id']}?assessment_type=mathematics", headers=student_headers,
    ).status_code == 404

    profile = f"/api/admin/students/{student_user.id}"
    detail = client.get(profile, headers=admin_headers).json()
    assert len(detail["psychometric_tests"]) == 3
    for kind, expected_assessment in (("physics", physics), ("mathematics", math), ("personality", personality)):
        history = detail[f"{kind}_assessment_history"]
        assert [(item["assessment_id"], item["completion_status"]) for item in history] == [
            (expected_assessment, "completed"),
        ]
        assert client.get(f"{profile}/psychometric-tests?assessment_type={kind}", headers=admin_headers).json() == history
        assert client.get(f"{profile}/assessments?assessment_type={kind}", headers=admin_headers).json() == history
    completed_students = client.get(
        "/api/admin/students?assessment_type=physics&assessment_activity=completed", headers=admin_headers,
    )
    assert completed_students.status_code == 200, completed_students.text
    assert completed_students.headers["X-Total-Count"] == "1"
    assert completed_students.json()[0]["assessment_attempts"] == 3
    assert client.get(
        "/api/admin/students?assessment_activity=in_progress", headers=admin_headers,
    ).json() == []
    assert client.get(f"{profile}/psychometric-tests", headers=student_headers).status_code == 403
    assert client.patch(f"{profile}/psychometric-tests", headers=admin_headers, json={}).status_code == 405
    assert db_session.scalar(select(func.count()).select_from(PsychometricResult)) == 3
    assert update(math, {"is_published": False}).status_code == 200
    assert client.post(f"{STUDENT}/start", headers=student_headers, json={"assessment_id": math}).status_code == 404
