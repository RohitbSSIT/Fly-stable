from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import text

from app.core.timezone import IST
from app.models import ExamAttempt, MockExamAttempt, PaymentEvent, PracticeAnswer
from app.services import admin_analytics_service as analytics, admin_service

OVERVIEW = "/api/admin/overview"


def test_command_center_aggregates_real_payments_and_activity(
    client, db_session, factory, make_user, student_user, other_student, admin_headers, student_headers, monkeypatch,
):
    now = datetime(2026, 11, 23, 12, tzinfo=IST)

    class FixedTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz)

    monkeypatch.setattr(admin_service, "datetime", FixedTime)
    third_student = make_user("student", name="Student Three")
    student_user.created_at = now - timedelta(days=1)
    other_student.created_at = now - timedelta(days=3)
    third_student.created_at = now - timedelta(days=45)
    db_session.commit()
    november = now.replace(day=1, hour=0)
    payments = [
        factory.payment(factory.order(student_user, amount), status=status, paid_at=paid_at, **fields)
        for amount, status, paid_at, fields in (
            ("100", "paid", november - timedelta(seconds=1), {"provider_payment_id": "pay_october"}),
            ("150", "paid", november + timedelta(seconds=1), {"provider_payment_id": "pay_november"}),
            ("20", "pending", None, {}),
            ("30", "failed", None, {}),
            ("40", "refunded", november, {"provider_payment_id": "pay_refund", "refunded_at": now}),
            ("90", "paid", None, {}),
        )
    ]
    factory.payment(
        factory.order(student_user, "60", status="cancelled"), status="paid",
        paid_at=november, provider_payment_id="pay_cancelled",
    )
    db_session.add(PaymentEvent(
        provider_event_id="evt_dashboard_capture", event_type="payment.captured", payment_id=payments[1].id,
        outcome="paid", received_at=now - timedelta(hours=1),
    ))
    subject = factory.subject()
    module = factory.module(factory.book(subject))
    question = factory.question(module)
    exam = factory.exam(subject)
    start = now - timedelta(hours=1)
    db_session.add_all([
        PracticeAnswer(user_id=user.id, question_id=question.id, answered_at=when, is_correct=True)
        for user, when in (
            (student_user, start), (student_user, start - timedelta(minutes=1)),
            (other_student, now - timedelta(days=3)), (third_student, now - timedelta(days=15)),
        )
    ])
    db_session.add_all([
        ExamAttempt(student_id=student_user.id, exam_id=exam.id, started_at=start,
                    submitted_at=start + timedelta(minutes=5), expires_at=start + timedelta(minutes=30), status="completed"),
        ExamAttempt(student_id=student_user.id, exam_id=exam.id, started_at=start,
                    submitted_at=start + timedelta(minutes=30), expires_at=start + timedelta(minutes=30), status="completed"),
        MockExamAttempt(student_id=student_user.id, subject_id=subject.id, total_questions=5, duration_minutes=30,
                        started_at=start, expires_at=start + timedelta(minutes=30),
                        submitted_at=start + timedelta(minutes=10), status="submitted"),
        MockExamAttempt(student_id=student_user.id, subject_id=subject.id, total_questions=5, duration_minutes=30,
                        started_at=start, expires_at=start + timedelta(minutes=30),
                        submitted_at=start - timedelta(minutes=1), status="submitted"),
        MockExamAttempt(student_id=student_user.id, subject_id=subject.id, total_questions=5, duration_minutes=30,
                        started_at=start, expires_at=start + timedelta(minutes=30), status="in_progress"),
    ])
    db_session.commit()

    assert client.get(OVERVIEW).status_code == 401
    assert client.get(OVERVIEW, headers=student_headers).status_code == 403
    window = {"start_date": "2026-11-20", "end_date": "2026-11-23"}
    response = client.get(OVERVIEW, headers=admin_headers, params=window)
    assert response.status_code == 200, response.text
    data = response.json()
    revenue = data["revenue_summary"]
    assert Decimal(revenue["total_collected"]) == 250
    assert Decimal(revenue["month_to_date_collected"]) == 150
    assert revenue["collected_payments"] == 2
    assert revenue["unverified_paid_records"] == 1
    assert Decimal(revenue["settlement_summary"]["refunded_amount"]) == 40
    assert revenue["settlement_summary"]["status"] == "unavailable"
    assert data["fleet_readiness"] == {
        "registered_students": 3, "online_now": None, "daily_active_users": 1,
        "weekly_active_users": 2, "monthly_active_users": 3, "dau_mau_percentage": 33.33,
    }
    assert data["mission_duration"] == {
        "average_learning_session_seconds": None, "average_mock_exam_seconds": 450,
        "average_flight_deck_session_seconds": None, "mock_exam_sample_count": 2,
    }
    points = data["growth_telemetry"]["points"]
    assert [point["registrations"] for point in points] == [1, 0, 1, 0]
    assert [point["active_students"] for point in points] == [1, 0, 0, 1]
    assert [point["activity_events"] for point in points] == [1, 0, 0, 7]
    weekly = client.get(OVERVIEW, headers=admin_headers, params=window | {"granularity": "week"}).json()
    assert [point["date"] for point in weekly["growth_telemetry"]["points"]] == ["2026-11-16", "2026-11-23"]
    assert {check["status"] for check in data["system_diagnostics"].values()} == {"operational"}
    assert client.get(OVERVIEW, headers=admin_headers, params=window | {"end_date": "2026-11-24"}).status_code == 422


def test_diagnostics_isolates_probe_errors(client, admin_headers, monkeypatch):
    original = analytics._probe
    statement_failure = "In-app"

    def broken_probe(db, statement, detail, failure, **kwargs):
        if detail.startswith(statement_failure):
            statement = text("SELECT id FROM missing_dashboard_probe")
        return original(db, statement, detail, failure, **kwargs)

    monkeypatch.setattr(analytics, "_probe", broken_probe)
    response = client.get(OVERVIEW, headers=admin_headers)
    assert response.status_code == 200, response.text
    health = response.json()["system_diagnostics"]
    assert health["notification_service"]["status"] == "degraded"
    assert health["payment_integration"]["status"] == "unavailable"
    assert health["rental_service"]["status"] == "operational"
    assert "missing_dashboard_probe" not in response.text
    statement_failure = "PostgreSQL"
    response = client.get(OVERVIEW, headers=admin_headers)
    assert response.status_code == 503
    assert response.json()["detail"]["system_diagnostics"]["postgresql"]["status"] == "unavailable"
    assert "missing_dashboard_probe" not in response.text
