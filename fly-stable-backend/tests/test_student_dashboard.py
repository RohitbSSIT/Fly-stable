from datetime import datetime, time, timedelta
from decimal import Decimal

from app.core.timezone import IST
from app.models import (
    ExamAnswer, ExamSchedule, MentorshipBooking, MentorshipPurpose, MockExamAttempt,
    PracticeAnswer, PsychometricAssessment, PsychometricAttempt, PsychometricResult,
    RentalOrder, RentalOrderItem, StudyProgress, Subscription, SubscriptionPlan,
)


BASE = "/api/students/dashboard"


def test_dashboard_uses_authenticated_student(
    client, db_session, factory, student_user, other_student, student_headers, other_student_headers,
):
    now = datetime.now(IST)
    subject = factory.subject(name="Navigation")
    book = factory.book(subject)
    chapter = factory.module(book, title="Charts")
    factory.module(book, title="Weather")
    factory.module(book, title="Draft", is_published=False)
    question = factory.question(chapter)
    options = factory.options(question)
    exam = factory.exam(subject, questions=[question], total_questions=20)
    attempt = factory.attempt(
        exam, student_user, status="completed", score=1, percentage=Decimal("25"),
        started_at=now, submitted_at=now,
    )
    plan = SubscriptionPlan(code="DASH", name="Dashboard Plan", duration_days=30, price=Decimal("299"))
    db_session.add(plan)
    db_session.flush()
    db_session.add_all([
        StudyProgress(user_id=student_user.id, module_id=chapter.id, status="completed", completed_at=now),
        PracticeAnswer(user_id=student_user.id, question_id=question.id, is_correct=False, answered_at=now),
        PracticeAnswer(user_id=other_student.id, question_id=question.id, is_correct=True),
        ExamAnswer(attempt_id=attempt.id, question_id=question.id, selected_option_id=options["B"].id,
                   is_correct=True, answered_at=now),
        ExamAnswer(attempt_id=attempt.id, question_id=question.id, selected_option_id=options["A"].id,
                   is_correct=False, answered_at=now - timedelta(minutes=1)),
        MockExamAttempt(student_id=student_user.id, subject_id=subject.id, total_questions=4,
                        duration_minutes=30, started_at=now - timedelta(minutes=10), expires_at=now,
                        submitted_at=now, status="submitted", correct_answers=2, incorrect_answers=1,
                        unanswered_questions=1, percentage=Decimal("50")),
        Subscription(user_id=student_user.id, plan_id=plan.id, starts_at=now - timedelta(days=1),
                     ends_at=now + timedelta(days=29)),
        Subscription(user_id=student_user.id, plan_id=plan.id, starts_at=now + timedelta(days=29),
                     ends_at=now + timedelta(days=59)),
    ])
    db_session.flush()

    assert client.get(f"{BASE}/overview").status_code == 401
    overview = client.get(f"{BASE}/overview", headers=student_headers).json()
    assert overview["student"]["name"] == student_user.name
    assert overview["current_subscription"]["plan_name"] == "Dashboard Plan"
    assert (overview["chapters_completed"], overview["total_chapters"]) == (1, 2)
    assert (overview["practice_accuracy"], overview["mock_exams_taken"], overview["best_exam_score"]) == (0, 2, 50)
    assert client.get(f"{BASE}/continue-learning", headers=student_headers).json()["chapter_id"] == str(chapter.id)
    assert client.get(f"{BASE}/continue-learning", headers=other_student_headers).json() is None
    syllabus = client.get(f"{BASE}/syllabus-progress", headers=student_headers).json()
    assert syllabus[0]["progress_percentage"] == 50
    recent = client.get(f"{BASE}/recent-mock-exams", headers=student_headers).json()
    assert len(recent) == 2
    assert recent[0]["accuracy"] == 100
    assert recent[0]["total_marks"] == 4
    assert client.get(f"{BASE}/recent-mock-exams", headers=other_student_headers).json() == []
    performance = client.get(f"{BASE}/performance", headers=student_headers).json()
    assert (performance["mcqs_attempted"], performance["correct_answers"], performance["incorrect_answers"]) == (5, 3, 2)
    assert performance["overall_accuracy"] == 60
    assert performance["history"][0]["mcqs_attempted"] == 5
    assert performance["strongest_subject"]["subject_id"] == str(subject.id)
    assert performance["weak_subjects"][0]["subject_id"] == str(subject.id)


def test_upcoming_exams_only_lists_stored_future_schedules(client, db_session, factory, student_headers):
    subject = factory.subject()
    scheduled_at = datetime.now(IST).replace(hour=11, minute=0, second=0, microsecond=0) + timedelta(days=1)
    assert client.get(f"{BASE}/upcoming-exams", headers=student_headers).json() == []
    db_session.add_all([
        ExamSchedule(subject_id=subject.id, name="Published exam", scheduled_at=scheduled_at),
        ExamSchedule(subject_id=subject.id, name="Past exam", scheduled_at=scheduled_at - timedelta(days=2)),
        ExamSchedule(subject_id=subject.id, name="Cancelled exam", scheduled_at=scheduled_at, status="cancelled"),
    ])
    db_session.flush()
    upcoming = client.get(f"{BASE}/upcoming-exams", headers=student_headers).json()
    assert [item["exam_name"] for item in upcoming] == ["Published exam"]
    assert upcoming[0]["scheduled_date"] == scheduled_at.date().isoformat()
    assert upcoming[0]["scheduled_time"] == "11:00:00"


def test_psychometric_status_and_latest_result_are_student_scoped(
    client, db_session, student_user, other_student, student_headers, other_student_headers,
):
    now = datetime.now(IST)
    physics = PsychometricAssessment(title="Physics", assessment_type="physics", duration_minutes=30)
    personality = PsychometricAssessment(title="Personality", assessment_type="personality", duration_minutes=30)
    db_session.add_all([physics, personality])
    db_session.flush()
    completed = PsychometricAttempt(
        student_id=student_user.id, assessment_id=physics.id, duration_minutes=30,
        question_ids=[], status="submitted", started_at=now - timedelta(days=1),
        created_at=now - timedelta(days=1),
    )
    pending = PsychometricAttempt(
        student_id=student_user.id, assessment_id=personality.id, duration_minutes=30,
        question_ids=[], status="submitted",
    )
    other = PsychometricAttempt(
        student_id=other_student.id, assessment_id=physics.id, duration_minutes=30,
        question_ids=[], status="submitted",
    )
    db_session.add_all([completed, pending, other])
    db_session.flush()
    result = PsychometricResult(attempt_id=completed.id, status="completed", score=Decimal("8"), max_score=Decimal("10"))
    other_result = PsychometricResult(attempt_id=other.id, status="completed", score=Decimal("9"), max_score=Decimal("10"))
    db_session.add_all([result, other_result, PsychometricResult(attempt_id=pending.id, status="pending")])
    db_session.flush()

    path = "/api/psychometric"
    assert client.get(f"{path}/status", headers=student_headers).json()["result_status"] == "pending"
    assert client.get(f"{path}/status?assessment_type=mathematics", headers=student_headers).json() is None
    latest = client.get(f"{path}/results/latest", headers=student_headers).json()
    assert latest["id"] == str(result.id)
    assert "personality_results" not in latest
    assert client.get(f"{path}/results/latest", headers=other_student_headers).json()["id"] == str(other_result.id)
    assert client.get(f"{path}/results/{result.id}", headers=other_student_headers).status_code == 404


def test_student_rentals_and_mentorship_are_scoped(
    client, db_session, factory, student_user, other_student, student_headers, other_student_headers, admin_headers,
):
    today = datetime.now(IST).date()
    future = today + timedelta(days=1)
    product = factory.rental_product(image_url="https://example.com/headset.png")
    order = RentalOrder(student_id=student_user.id, order_number="DASH-1", start_date=today,
                        end_date=future, rental_amount=Decimal("200"), total_amount=Decimal("200"))
    purpose = MentorshipPurpose(name="Career", description="Career planning", price=Decimal("100"))
    db_session.add_all([order, purpose])
    db_session.flush()
    db_session.add(RentalOrderItem(
        rental_order_id=order.id, product_id=product.id, quantity=1,
        price_per_day=Decimal("100"), total_amount=Decimal("200"),
    ))

    def booking(student, date, status):
        return MentorshipBooking(
            student_id=student.id, purpose_id=purpose.id, student_name=student.name, student_email=student.email,
            purpose_name=purpose.name, purpose_description=purpose.description, session_date=date,
            start_time=time(12), end_time=time(13), duration_minutes=60, amount=purpose.price, booking_status=status,
        )

    upcoming = booking(student_user, future, "confirmed")
    db_session.add_all([
        upcoming, booking(student_user, future, "cancelled"), booking(student_user, today - timedelta(days=1), "completed"),
        booking(other_student, future, "pending"),
    ])
    db_session.flush()

    rentals = client.get("/api/rentals/my-orders", headers=student_headers).json()
    assert [item["id"] for item in rentals] == [str(order.id)]
    assert rentals[0]["items"][0]["product_image_url"] == product.image_url
    assert client.get("/api/rentals/my-orders?status=cancelled", headers=student_headers).json() == []
    assert client.get("/api/rentals/my-orders", headers=other_student_headers).json() == []
    assert client.get(f"/api/rentals/{order.id}", headers=student_headers).status_code == 200
    assert client.get(f"/api/rentals/{order.id}", headers=other_student_headers).status_code == 404
    assert len(client.get("/api/mentorship/my-bookings", headers=student_headers).json()) == 3
    sessions = client.get("/api/mentorship/upcoming-sessions", headers=student_headers).json()
    assert [item["id"] for item in sessions] == [str(upcoming.id)]
    assert sessions[0]["mentor"] is None
    response = client.patch(
        f"/api/admin/mentorship/bookings/{upcoming.id}", headers=admin_headers,
        json={"mentor_name": "  Asha Kapoor  "},
    )
    assert response.status_code == 200, response.text
    assert client.get("/api/mentorship/upcoming-sessions", headers=student_headers).json()[0]["mentor"] == {
        "name": "Asha Kapoor",
    }
    assert response.json()["booking_status"] == "confirmed"


def test_dashboard_routes_require_student_authentication():
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app)
    for path in (
        f"{BASE}/overview", f"{BASE}/continue-learning", f"{BASE}/syllabus-progress",
        f"{BASE}/recent-mock-exams", f"{BASE}/upcoming-exams", f"{BASE}/performance",
        "/api/psychometric/status", "/api/psychometric/results/latest",
        "/api/rentals/my-orders", "/api/mentorship/my-bookings", "/api/mentorship/upcoming-sessions",
    ):
        assert client.get(path).status_code == 401, path
