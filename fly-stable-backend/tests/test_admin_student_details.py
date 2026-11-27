from datetime import datetime, timedelta
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import select

from app.core.timezone import IST
from app.models import (
    Admin, AdminAccessRequest, AdminUser, ExamAttempt, MentorshipBooking, MentorshipPurpose, MockExamAttempt,
    OrderItem, PsychometricAssessment, PsychometricAttempt, PsychometricResult, StudyProgress, Subscription,
    SubscriptionPlan, SuperAdmin,
)
from tests.helpers import auth_headers

STUDENTS = "/api/admin/students"


def test_admin_student_directory_filters_and_paginates(
    client, db_session, factory, student_user, other_student, admin_headers,
):
    factory.profile(student_user, student_id="FLY-12345")
    other_student.status = "inactive"
    db_session.commit()

    for value in ("FLY-123", str(student_user.id), student_user.name, student_user.email, student_user.phone):
        response = client.get(STUDENTS, params={"search": value}, headers=admin_headers)
        assert response.status_code == 200, response.text
        assert [row["id"] for row in response.json()] == [str(student_user.id)]
    response = client.get(STUDENTS, params={
        "account_status": "inactive", "subscription_status": "none",
        "registered_from": datetime.now(IST).date().isoformat(),
        "registered_to": datetime.now(IST).date().isoformat(),
    }, headers=admin_headers)
    assert [row["id"] for row in response.json()] == [str(other_student.id)]
    sorted_page = client.get(STUDENTS, params={
        "sort_by": "name", "sort_order": "asc", "limit": 1, "offset": 1,
    }, headers=admin_headers)
    assert [row["id"] for row in sorted_page.json()] == [str(other_student.id)]


def test_complete_student_details_and_read_only_access(
    client, db_session, factory, admin_user, admin_headers, student_user, student_headers,
):
    now = datetime.now(IST)
    factory.profile(student_user, student_id="FLY-54321", city="Pune")
    subject = factory.subject()
    book = factory.book(subject)
    module = factory.module(book)
    exam = factory.exam(subject, title="Navigation Exam", total_questions=10)
    db_session.add_all([
        StudyProgress(user_id=student_user.id, module_id=module.id, status="completed", completed_at=now),
        ExamAttempt(student_id=student_user.id, exam_id=exam.id, started_at=now - timedelta(hours=2),
                    expires_at=now - timedelta(hours=1)),
        MockExamAttempt(student_id=student_user.id, subject_id=subject.id, book_id=book.id, total_questions=10,
                        duration_minutes=60, started_at=now - timedelta(hours=2), expires_at=now - timedelta(hours=1),
                        submitted_at=now - timedelta(hours=1), status="submitted", correct_answers=7,
                        incorrect_answers=2, unanswered_questions=1, percentage=Decimal("70.00")),
    ])

    assessment = PsychometricAssessment(title="Personality Profile", assessment_type="personality", duration_minutes=10)
    purpose = MentorshipPurpose(name="Career Guidance", description="Aviation careers", price=Decimal("50"))
    sub_admin = AdminUser(
        name="Sub Admin", email="sub-admin@example.com", password_hash="opaque",
        email_verified=True, admin_role="sub_admin",
    )
    plans = [
        SubscriptionPlan(code=code, name=code.capitalize(), price=Decimal("99"), duration_days=days)
        for code, days in (("monthly", 30), ("half-yearly", 180), ("annual", 365))
    ]
    db_session.add_all([assessment, purpose, sub_admin, *plans])
    db_session.flush()
    attempt = PsychometricAttempt(
        student_id=student_user.id, assessment_id=assessment.id, status="submitted", duration_minutes=10,
        question_ids=[], submitted_at=now,
    )
    account = Admin(user_id=sub_admin.id, is_active=True)
    super_admin = db_session.scalar(select(SuperAdmin).where(SuperAdmin.user_id == admin_user.id))
    db_session.add_all([attempt, account])
    db_session.flush()
    db_session.add_all([
        PsychometricResult(attempt_id=attempt.id, status="completed", report={"traits": {"focus": 90}}),
        AdminAccessRequest(
            name=sub_admin.name, email=sub_admin.email, reviewer_id=super_admin.id,
            admin_account_id=account.id, applicant_user_id=sub_admin.id, status="Approved", reviewed_at=now,
        ),
        MentorshipBooking(
            student_id=student_user.id, purpose_id=purpose.id, student_name=student_user.name,
            student_email=student_user.email, purpose_name=purpose.name, purpose_description=purpose.description,
            session_date=now.date(), start_time=now.time().replace(tzinfo=None),
            end_time=(now + timedelta(minutes=30)).time().replace(tzinfo=None),
            duration_minutes=30, amount=purpose.price, booking_status="completed",
        ),
    ])
    db_session.commit()
    active_order = factory.order(student_user, status="confirmed")
    payment = factory.payment(active_order, status="paid")
    db_session.add(OrderItem(
        order_id=active_order.id, item_type="subscription_plan", item_id=plans[2].id, quantity=1,
        unit_price=plans[2].price, total_amount=plans[2].price,
    ))
    for index, plan in enumerate(plans):
        starts_at = now - timedelta(days=(2 - index) * 400 + 1)
        db_session.add(Subscription(
            user_id=student_user.id, plan_id=plan.id, starts_at=starts_at,
            ends_at=starts_at + timedelta(days=plan.duration_days),
            order_id=active_order.id if index == 2 else None,
        ))
    unrelated = factory.payment(factory.order(student_user))
    path = f"{STUDENTS}/{student_user.id}"
    section_paths = [
        "rentals", "subscriptions", "mock-exams", "psychometric-tests", "learning-progress", "mentorship",
    ]

    for headers in (admin_headers, auth_headers(sub_admin)):
        result = client.get(path, headers=headers)
        assert result.status_code == 200, result.text
        detail = result.json()
        assert detail["student_id"] == "FLY-54321"
        assert detail["profile"]["city"] == "Pune"
        assert "password_hash" not in detail
        assert detail["subscriptions"]["current_plan"]["duration_months"] == 12
        assert [entry["duration_months"] for entry in detail["subscriptions"]["history"]] == [12, 6, 1]
        payment_ids = [item["id"] for item in detail["subscriptions"]["payment_history"]]
        assert payment_ids == [str(payment.id)] and str(unrelated.id) not in payment_ids
        assert detail["mock_exams"][0]["incorrect_answers"] == 2
        assert detail["psychometric_tests"][0]["result"]["report"] == {"traits": {"focus": 90}}
        assert detail["learning_progress"]["completed_modules"] == [str(module.id)]
        assert detail["mentorship"]["bookings"][0]["booking_status"] == "completed"
        assert client.get(f"{STUDENTS}/FLY-54321", headers=headers).json() == detail
        assert client.patch(path, json={"name": "Changed"}, headers=headers).status_code == 405
        assert client.delete(path, headers=headers).status_code == 405
        for section in section_paths:
            assert client.get(f"{path}/{section}", headers=headers).json() == detail[section.replace("-", "_")]

    sub_headers = auth_headers(sub_admin)
    assert client.patch(f"{path}/status", json={"status": "inactive"}, headers=sub_headers).status_code == 403
    assert client.patch(f"{path}/application", json={"status": "approved"}, headers=sub_headers).status_code == 403
    assert client.put(f"/api/students/{student_user.id}/profile", json={"city": "Changed"}, headers=sub_headers).status_code == 403
    assert client.get(path).status_code == 401
    assert client.get(path, headers=student_headers).status_code == 403
    assert client.get(f"{STUDENTS}/{uuid4()}", headers=admin_headers).status_code == 404
    active_students = client.get(STUDENTS, params={"subscription_status": "active"}, headers=admin_headers)
    assert [row["id"] for row in active_students.json()] == [str(student_user.id)]
    db_session.expire_all()
    assert db_session.scalar(select(ExamAttempt.status).where(ExamAttempt.exam_id == exam.id)) == "in_progress"
