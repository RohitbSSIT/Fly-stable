"""
Migration consistency: can a brand-new database be built with
`alembic upgrade head`, and does it match the SQLAlchemy models?

Safety: this runs ONLY inside a temporary schema (alembic_check_xxxx) that
the test creates in the TEST database, and it removes only that schema at
the end. The app engine is replaced so Alembic cannot reach any other
database.
"""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from threading import Barrier

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, func, inspect, select, text
from sqlalchemy.orm import Session

import app.core.database as database
from app.core.config import settings
from app.main import app
from app.models import (
    Admin, AdminAccessRequest, AdminUser, MentorshipBooking, MentorshipPurpose, Order, OrderItem, Payment,
    PsychometricAnswer, PsychometricAssessment, PsychometricAttempt, PsychometricQuestion, PsychometricResult,
    StudentProfile, SubscriptionPlan, SuperAdmin, User,
)
from app.models.referral import StudentReferral
from app.schemas.admin_access import AdminSignupRequest
from app.services import admin_access_service
from app.services.auth_service import (
    active_admin_account, issue_refresh_token, password_hash, password_matches, rotate_refresh_token,
)
from tests.conftest import PROJECT_ROOT, TEST_DATABASE_URL
from tests.helpers import DEFAULT_PASSWORD


def _insert_user(db, *, email, password, phone=None, email_verified=True):
    # Raw SQL: before f324ad629dd2 the users table has no admin_kind column, so the ORM model cannot insert.
    user_id = uuid.uuid4()
    db.execute(text("""
        INSERT INTO users (id, name, email, phone, password_hash, role, status, email_verified, phone_verified, created_at, updated_at)
        VALUES (:id, 'Existing Admin', :email, :phone, :password, 'admin', 'active', :verified, :phone_verified, now(), now())
        """), {
        "id": user_id, "email": email, "phone": phone, "password": password,
        "verified": email_verified, "phone_verified": phone is not None,
    })
    return user_id


@pytest.fixture
def empty_schema_engine(db_engine, monkeypatch):
    schema = f"alembic_check_{uuid.uuid4().hex[:8]}"
    with db_engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))

    engine = create_engine(TEST_DATABASE_URL)

    @event.listens_for(engine, "connect")
    def use_schema(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute(f'SET search_path TO "{schema}"')
        cursor.close()
        dbapi_connection.commit()

    # alembic/env.py uses app.core.database.engine in online mode.
    monkeypatch.setattr(database, "engine", engine)
    try:
        yield engine, schema
    finally:
        engine.dispose()
        with db_engine.begin() as connection:
            # Removes only the temporary schema created above.
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))


def test_upgrade_head_builds_a_fresh_database_matching_the_models(empty_schema_engine):
    engine, schema = empty_schema_engine
    assert str(database.engine.url) == str(engine.url)  # never the real engine

    command.upgrade(Config(str(PROJECT_ROOT / "alembic.ini")), "head")

    inspector = inspect(engine)
    tables = set(inspector.get_table_names(schema=schema)) - {"alembic_version"}
    assert tables == set(database.Base.metadata.tables)

    for name, table in database.Base.metadata.tables.items():
        migrated = {column["name"] for column in inspector.get_columns(name, schema=schema)}
        assert migrated == {column.name for column in table.columns}, name


def test_migration_history_has_a_single_head():
    from alembic.script import ScriptDirectory

    script = ScriptDirectory.from_config(Config(str(PROJECT_ROOT / "alembic.ini")))
    assert len(script.get_heads()) == 1


def test_referral_migration_links_existing_qualifying_payment(empty_schema_engine, monkeypatch):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "8f4e2c1a7b39")
    monkeypatch.setattr(settings, "REFERRAL_MIN_SUBSCRIPTION_VALUE", Decimal("100.00"))
    first_capture = datetime(2026, 1, 2, tzinfo=UTC)
    referral_id = uuid.uuid4()
    with Session(engine) as db:
        referrer = User(name="Referrer", email="referrer@example.com", phone="9000000101", password_hash="opaque")
        referred = User(name="Referred", email="referred@example.com", phone="9000000102", password_hash="opaque")
        plan = SubscriptionPlan(code="STANDARD", name="Standard", price=Decimal("199.00"), duration_days=30)
        db.add_all([referrer, referred, plan])
        db.flush()
        db.execute(text("""
            INSERT INTO student_referrals (id, referrer_user_id, referred_user_id, registered_at)
            VALUES (:id, :referrer, :referred, :registered_at)
        """), {"id": referral_id, "referrer": referrer.id, "referred": referred.id,
                "registered_at": first_capture - timedelta(hours=1)})
        for index, paid_at in enumerate((first_capture - timedelta(days=1), first_capture)):
            order = Order(user_id=referred.id, order_number=f"TEST-{index}", total_amount=plan.price, status="confirmed")
            db.add(order)
            db.flush()
            db.add_all([
                OrderItem(order_id=order.id, item_type="subscription_plan", item_id=plan.id,
                          quantity=1, unit_price=plan.price, total_amount=plan.price),
                Payment(order_id=order.id, user_id=referred.id, amount=plan.price,
                        provider_order_id=f"order_test_{index}", provider_payment_id=f"pay_test_{index}",
                        paid_at=paid_at, status="paid"),
            ])
        qualifying_order_id = order.id
        db.commit()

    command.upgrade(config, "head")
    with Session(engine) as db:
        referral = db.get(StudentReferral, referral_id)
        assert (referral.referral_status, referral.qualifying_order_id, referral.eligible_at) == (
            "eligible", qualifying_order_id, first_capture,
        )


def test_separate_assessment_migration_preserves_legacy_attempts_and_results(empty_schema_engine):
    from app.services.psychometric_service import get_result, list_assessments

    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "a429ad783fb1")
    combined_id, local_id, provider_id = (uuid.uuid4() for _ in range(3))
    question_id, attempt_id, answer_id, result_id = (uuid.uuid4() for _ in range(4))
    with Session(engine) as db:
        student = User(name="Legacy Student", email="legacy-psych@example.com", phone="9000000022", password_hash="opaque")
        db.add(student)
        db.flush()
        db.execute(text("""
            INSERT INTO psychometric_assessments
                (id, title, assessment_type, duration_minutes, provider_key, is_published, created_at, updated_at)
            VALUES (:combined, 'Combined', 'physics_math', 30, NULL, true, now(), now()),
                   (:local, 'Local', 'personality', 20, NULL, true, now(), now()),
                   (:provider, 'Provider', 'personality', 20, 'partner', true, now(), now())
        """), {"combined": combined_id, "local": local_id, "provider": provider_id})
        db.execute(text("""
            INSERT INTO psychometric_questions
                (id, assessment_id, prompt, options, correct_option_key, question_order, created_at)
            VALUES (:id, :assessment, 'Legacy question',
                '[{"key":"A","text":"First"},{"key":"B","text":"Second"}]', 'A', 0, now())
        """), {"id": question_id, "assessment": combined_id})
        db.execute(text("""
            INSERT INTO psychometric_attempts
                (id, assessment_id, student_id, duration_minutes, question_ids, status, started_at, submitted_at, created_at)
            VALUES (:id, :assessment, :student, 30, json_build_array(CAST(:question AS text)), 'submitted', now(), now(), now())
        """), {"id": attempt_id, "assessment": combined_id, "student": student.id, "question": str(question_id)})
        db.execute(text("""
            INSERT INTO psychometric_answers
                (id, attempt_id, question_id, selected_option_key, answered_at)
            VALUES (:id, :attempt, :question, 'A', now())
        """), {"id": answer_id, "attempt": attempt_id, "question": question_id})
        db.execute(text("""
            INSERT INTO psychometric_results
                (id, attempt_id, status, score, max_score, report, created_at, updated_at)
            VALUES (:id, :attempt, 'completed', 1, 1, json_build_object('score_type', 'raw', 'correct_answers', 1), now(), now())
        """), {"id": result_id, "attempt": attempt_id})
        db.commit()

    command.upgrade(config, "b73e94ba2901")
    with Session(engine) as db:
        active_assessments = [
            PsychometricAssessment(title=f"Standalone {kind}", assessment_type=kind, duration_minutes=15)
            for kind in ("physics", "mathematics", "personality")
        ]
        db.add_all(active_assessments)
        db.flush()
        standalone_ids = {row.id: row.assessment_type for row in active_assessments}
        db.commit()

    command.upgrade(config, "head")
    with Session(engine) as db:
        combined = db.get(PsychometricAssessment, combined_id)
        assert combined.assessment_type == "physics_math" and not combined.is_published
        assert not db.get(PsychometricAssessment, local_id).is_published
        assert db.get(PsychometricAssessment, provider_id).is_published
        assert {item_id: db.get(PsychometricAssessment, item_id).assessment_type for item_id in standalone_ids} == standalone_ids
        assert db.get(PsychometricQuestion, question_id).marks == 1
        attempt = db.get(PsychometricAttempt, attempt_id)
        assert attempt.question_ids == [str(question_id)]
        assert db.get(PsychometricAnswer, answer_id).selected_option_key == "A"
        assert db.get(PsychometricResult, result_id).report["correct_answers"] == 1
        result = get_result(result_id, attempt.student_id, db)
        assert (result.assessment_type, result.completion_status, result.percentage) == ("physics_math", "completed", 100)
        for published_only in (True, False):
            active_list = list_assessments(db, published_only=published_only, limit=50, offset=0)
            assert combined_id not in {assessment.id for assessment in active_list}


def test_book_access_upgrade_keeps_existing_books_and_their_free_chapters_open(empty_schema_engine):
    # HIGH-01: a chapter is free only in a free book, so books that existed before the Free/Paid
    # flag must come out Free; otherwise every free chapter would lock on upgrade.
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "b5c8e2f41a7d")
    with engine.begin() as connection:
        subject_id = connection.scalar(text("""
            INSERT INTO subjects (id, name, code, display_order, is_active, created_at, updated_at)
            VALUES (gen_random_uuid(), 'Navigation', 'NAV-LEGACY', 0, true, now(), now()) RETURNING id
        """))
        book_id = connection.scalar(text("""
            INSERT INTO books (id, subject_id, name, display_order, is_active, created_at, updated_at)
            VALUES (gen_random_uuid(), :subject, 'Legacy book', 0, true, now(), now()) RETURNING id
        """), {"subject": subject_id})
    command.upgrade(config, "e49a1c7d2f60")
    with engine.begin() as connection:
        assert connection.scalar(text("SELECT is_free FROM books WHERE id = :id"), {"id": book_id}) is True
        # No server default is left behind: new books take the application's default (Paid).
        assert connection.scalar(text("""
            SELECT column_default FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'books' AND column_name = 'is_free'
        """)) is None


def test_rental_checkout_upgrade_preserves_legacy_prices_and_status_history(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "d37cbca84f22")
    with engine.begin() as connection:
        student_id = connection.scalar(text("""
            INSERT INTO users (id, name, email, phone, password_hash, role, status, email_verified,
                               phone_verified, created_at, updated_at)
            VALUES (gen_random_uuid(), 'Existing Student', 'legacy-student@example.com', '9000000001',
                    'opaque', 'student', 'active', true, true, now(), now())
            RETURNING id
        """))
        connection.execute(text("""
            INSERT INTO rental_products (id, product_code, name, price_per_day, security_deposit,
                                         quantity, available_quantity, status, created_at, updated_at)
            VALUES (gen_random_uuid(), 'LEGACY', 'Headset', 100, 350, 2, 1, 'active', now(), now())
        """))
        order_id = connection.scalar(text("""
            INSERT INTO rental_orders (id, student_id, order_number, start_date, end_date,
                                       total_amount, security_deposit, status, created_at, updated_at)
            VALUES (gen_random_uuid(), :student_id, 'RENT-LEGACY', current_date, current_date,
                    100, 350, 'approved', now(), now())
            RETURNING id
        """), {"student_id": student_id})
        connection.execute(text("""
            INSERT INTO rental_status_history (id, rental_order_id, from_status, to_status, created_at)
            VALUES (gen_random_uuid(), :order_id, 'pending', 'approved', now())
        """), {"order_id": order_id})

    command.upgrade(config, "head")
    with engine.connect() as connection:
        order = connection.execute(text("""
            SELECT rental_amount, security_deposit, total_amount, status, payment_due FROM rental_orders WHERE id = :id
        """), {"id": order_id}).one()
        assert tuple(order) == (Decimal("100"), Decimal("350"), Decimal("450"), "approved", False)
        assert connection.scalar(text("SELECT deposit_required FROM rental_products WHERE product_code = 'LEGACY'"))
        assert connection.scalar(text("SELECT to_status FROM rental_status_history WHERE rental_order_id = :id"),
                                 {"id": order_id}) == "approved"
    command.downgrade(config, "d37cbca84f22")
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT total_amount FROM rental_orders WHERE id = :id"),
                                 {"id": order_id}) == Decimal("100")


def test_upgrade_links_existing_admin_and_preserves_credentials(empty_schema_engine, monkeypatch):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "c868e83f598f")
    original_hash = password_hash.hash(DEFAULT_PASSWORD)
    with Session(engine) as db:
        user_id = _insert_user(db, email="Existing@Example.com", password=original_hash, phone="9000000001")
        db.commit()
    command.upgrade(config, "head")
    with Session(engine) as db:
        account = db.scalar(select(SuperAdmin).where(SuperAdmin.user_id == user_id))
        assert account.role == "super_admin" and account.is_active
        # The administrator moved to admin_users with the same id and password, out of the student table.
        admin = db.get(AdminUser, user_id)
        assert (admin.admin_role, admin.password_hash, admin.email) == (
            "super_admin", original_hash, "existing@example.com",
        )
        assert db.get(User, user_id) is None

    def get_db():
        with Session(engine) as db:
            yield db

    monkeypatch.setitem(app.dependency_overrides, database.get_db, get_db)
    with TestClient(app) as client:
        credentials = {"username": "Existing@Example.com", "password": DEFAULT_PASSWORD}
        response = client.post("/api/admin/login", data=credentials)
        assert response.status_code == 200, response.text
        headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
        assert client.get("/api/admin/me", headers=headers).json()["role"] == "super_admin"
        assert client.post("/api/auth/login", data=credentials).status_code == 401


def test_sub_admin_split_preserves_existing_account_state_and_sessions(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "d8c259ce04a3")
    password = password_hash.hash(DEFAULT_PASSWORD)
    add_account = text(
        "INSERT INTO admin_accounts (id, user_id, email, role, is_active) VALUES (:id, :user, :email, :role, :active)"
    )
    with Session(engine) as db:
        reviewer_id = uuid.uuid4()
        reviewer_user = _insert_user(db, email="reviewer@example.com", password=password, email_verified=False)
        db.execute(add_account, {
            "id": reviewer_id, "user": reviewer_user, "email": "reviewer@example.com",
            "role": "super_admin", "active": True,
        })
        accounts = []
        for active in (True, False):
            email = f"admin-{str(active).lower()}@example.com"
            user_id = _insert_user(db, email=email, password=password)
            account_id = uuid.uuid4()
            db.execute(add_account, {
                "id": account_id, "user": user_id, "email": email, "role": "sub_admin", "active": active,
            })
            db.execute(text("""
                INSERT INTO admin_access_requests (id, name, email, status, reviewer_id, reviewed_at, admin_account_id)
                VALUES (:id, 'Existing Sub Admin', :email, 'Approved', :reviewer, now(), :account)
                """), {"id": uuid.uuid4(), "email": email, "reviewer": reviewer_id, "account": account_id})
            accounts.append((account_id, user_id, active))
        db.commit()

    command.upgrade(config, "head")
    with Session(engine) as db:
        refresh = issue_refresh_token(db, db.get(AdminUser, accounts[0][1]), None, scope="admin")
        db.commit()
        assert db.get(SuperAdmin, reviewer_id).is_active
        assert db.get(Admin, reviewer_id) is None
        for account_id, user_id, active in accounts:
            assert db.get(Admin, account_id).is_active is active
            assert db.get(SuperAdmin, account_id) is None
            user = db.get(AdminUser, user_id)
            assert user.password_hash == password
            assert (active_admin_account(db, user) is not None) is active
            assert db.scalar(select(AdminAccessRequest.reviewer_id).where(
                AdminAccessRequest.admin_account_id == account_id
            )) == reviewer_id
        refreshed, _ = rotate_refresh_token(db, refresh, None, scope="admin")
        assert refreshed.id == accounts[0][1]

    command.downgrade(config, "d8c259ce04a3")
    with Session(engine) as db:
        for account_id, _, active in accounts:
            restored = db.execute(text("SELECT role, is_active FROM admin_accounts WHERE id = :id"), {"id": account_id})
            assert tuple(restored.one()) == ("sub_admin", active)


@pytest.mark.parametrize("decisions", [("Approved", "Approved"), ("Approved", "Rejected")])
def test_simultaneous_reviews_record_one_decision(empty_schema_engine, decisions):
    from fastapi import HTTPException

    engine, _ = empty_schema_engine
    command.upgrade(Config(str(PROJECT_ROOT / "alembic.ini")), "head")
    with Session(engine, autoflush=False) as db:
        super_admin = AdminUser(
            name="Reviewer", email="reviewer@example.com", phone="9000000001",
            password_hash="unused", admin_role="super_admin", email_verified=True,
        )
        db.add(super_admin)
        db.flush()
        account = SuperAdmin(user_id=super_admin.id, is_active=True)
        db.add(account)
        db.flush()
        reviewer_id = account.id
        request_id = admin_access_service.submit_request(
            db, AdminSignupRequest(name="Applicant", email="applicant@example.com")
        ).id

    start = Barrier(2, timeout=10)

    def review(decision):
        with Session(engine, autoflush=False) as db:
            start.wait()
            try:
                _, changed = admin_access_service.review_request(db, request_id, reviewer_id, decision)
            except HTTPException as error:
                return error.status_code
            return 201 if changed else 200

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(review, decisions))
    assert results == ([200, 201] if decisions[0] == decisions[1] else [201, 409])
    with Session(engine) as db:
        processed = db.get(AdminAccessRequest, request_id)
        assert processed.reviewer_id == reviewer_id and processed.reviewed_at is not None
        account_count = db.scalar(select(func.count()).select_from(Admin))
        assert account_count == int(processed.status == "Approved")
        assert (processed.admin_account_id is not None) == (processed.status == "Approved")


def _insert_admin_at_f324(db, *, email="owner@example.com", role="super_admin"):
    """An administrator as stored before admin_users existed (a users row plus its role row)."""
    user_id = uuid.uuid4()
    db.execute(text("""
        INSERT INTO users (id, name, email, password_hash, role, admin_kind, status, email_verified,
                           phone_verified, created_at, updated_at)
        VALUES (:id, 'Owner', :email, 'hash', 'admin', :role, 'active', true, false, now(), now())
        """), {"id": user_id, "email": email, "role": role})
    db.execute(text("INSERT INTO super_admins (id, user_id, is_active) VALUES (:id, :user, true)"),
               {"id": uuid.uuid4(), "user": user_id})
    return user_id


def test_separating_admins_keeps_content_attribution_sessions_and_codes(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "f324ad629dd2")
    with Session(engine) as db:
        admin_id = _insert_admin_at_f324(db)
        student_id = _insert_user(db, email="student@example.com", password="hash", phone="9000000002")
        db.execute(text("UPDATE users SET role = 'student' WHERE id = :id"), {"id": student_id})
        db.execute(text("""
            INSERT INTO subjects (id, code, name, display_order, is_active, created_by, updated_by,
                                  created_at, updated_at)
            VALUES (gen_random_uuid(), 'AIRREG', 'Air Regulations', 0, true, :admin, :admin, now(), now())
            """), {"admin": admin_id})
        db.execute(text("""
            INSERT INTO refresh_tokens (id, user_id, token_hash, session_scope, expires_at, created_at)
            VALUES (gen_random_uuid(), :admin, 'admin-token', 'admin', now() + interval '1 day', now()),
                   (gen_random_uuid(), :student, 'student-token', 'student', now() + interval '1 day', now())
            """), {"admin": admin_id, "student": student_id})
        db.execute(text("""
            INSERT INTO otp_verifications (id, user_id, phone, email, otp_hash, purpose, expires_at, attempts,
                                           created_at)
            VALUES (gen_random_uuid(), :admin, '', 'owner@example.com', 'x', 'admin_setup',
                    now() + interval '5 minutes', 0, now())
            """), {"admin": admin_id})
        db.commit()

    command.upgrade(config, "head")
    with Session(engine) as db:
        assert db.scalar(text("SELECT created_by FROM subjects")) == admin_id
        assert db.scalar(text("SELECT admin_user_id FROM admin_refresh_tokens WHERE token_hash = 'admin-token'")) == admin_id
        assert db.scalar(text("SELECT count(*) FROM refresh_tokens")) == 1
        assert db.scalar(text("SELECT admin_user_id FROM otp_verifications")) == admin_id
        assert db.scalar(text("SELECT count(*) FROM users")) == 1  # only the student is left

    command.downgrade(config, "f324ad629dd2")
    with Session(engine) as db:
        assert db.scalar(text("SELECT admin_kind FROM users WHERE id = :id"), {"id": admin_id}) == "super_admin"
        assert db.scalar(text("SELECT created_by FROM subjects")) == admin_id
        assert db.scalar(text("SELECT count(*) FROM refresh_tokens WHERE session_scope = 'admin'")) == 1
        assert db.scalar(text("SELECT user_id FROM otp_verifications")) == admin_id


def test_separating_admins_stops_when_student_data_uses_an_admin_account(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "f324ad629dd2")
    with Session(engine) as db:
        admin_id = _insert_admin_at_f324(db)
        db.execute(text("""
            INSERT INTO student_profiles (id, user_id, created_at, updated_at)
            VALUES (gen_random_uuid(), :admin, now(), now())
            """), {"admin": admin_id})
        db.commit()

    with pytest.raises(RuntimeError, match="need a verified email and phone"):
        command.upgrade(config, "head")
    with Session(engine) as db:
        # Nothing changed: the administrator is still where it was.
        assert db.scalar(text("SELECT role FROM users WHERE id = :id"), {"id": admin_id}) == "admin"


def test_separating_admins_moves_student_records_together(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "f324ad629dd2")
    original_hash = password_hash.hash(DEFAULT_PASSWORD)
    with Session(engine, expire_on_commit=False) as db:
        admin_id = _insert_admin_at_f324(db)
        db.execute(text("""
            UPDATE users SET phone = '9000000001', phone_verified = true, password_hash = :hash
            WHERE id = :id
        """), {"id": admin_id, "hash": original_hash})
        order = Order(user_id=admin_id, order_number="LEGACY-1", total_amount=100)
        purpose = MentorshipPurpose(name="Guidance", description="Career guidance", price=100)
        profile_id = uuid.uuid4()
        db.execute(text("""
            INSERT INTO student_profiles (id, user_id, created_at, updated_at)
            VALUES (:id, :user_id, now(), now())
        """), {"id": profile_id, "user_id": admin_id})
        db.add_all([order, purpose])
        db.flush()
        payment_id = db.scalar(text("""
            INSERT INTO payments (id, order_id, user_id, provider, provider_order_id, amount, status,
                                  created_at, updated_at)
            VALUES (gen_random_uuid(), :order_id, :user_id, 'razorpay', 'legacy-1', 100, 'pending', now(), now())
            RETURNING id
        """), {"order_id": order.id, "user_id": admin_id})
        booking_id = db.scalar(text("""
            INSERT INTO mentorship_bookings (
                id, student_id, purpose_id, student_name, student_email, purpose_name, purpose_description,
                session_date, start_time, end_time, duration_minutes, amount, payment_status, booking_status,
                created_at, updated_at
            )
            VALUES (
                gen_random_uuid(), :student_id, :purpose_id, 'Booking Contact', 'contact@example.com',
                :purpose_name, :purpose_description, :session_date, :start_time, :end_time, 60, 100,
                'not_required', 'pending', now(), now()
            )
            RETURNING id
        """), {
            "student_id": admin_id, "purpose_id": purpose.id, "purpose_name": purpose.name,
            "purpose_description": purpose.description, "session_date": date(2026, 11, 30),
            "start_time": time(12), "end_time": time(13),
        })
        db.commit()

    command.upgrade(config, "head")
    with Session(engine) as db:
        admin = db.get(AdminUser, admin_id)
        student = db.scalar(select(User).where(User.email == admin.email))
        assert student.id != admin.id and db.get(User, admin.id) is None
        assert student.role == "student" and student.email_verified and student.phone_verified
        assert student.phone == admin.phone == "9000000001"
        assert password_matches(DEFAULT_PASSWORD, admin.password_hash)
        assert not password_matches(DEFAULT_PASSWORD, student.password_hash)
        assert db.get(Order, order.id).user_id == student.id
        migrated_payment = db.get(Payment, payment_id)
        assert (migrated_payment.user_id, migrated_payment.order_id) == (student.id, order.id)
        migrated_booking = db.get(MentorshipBooking, booking_id)
        assert (migrated_booking.student_id, migrated_booking.student_email) == (student.id, "contact@example.com")
        assert db.get(StudentProfile, profile_id).user_id == student.id


def test_two_way_notifications_downgrade_preserves_existing_tables(empty_schema_engine):
    engine, schema = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "a6cb83b915df")
    original_tables = set(inspect(engine).get_table_names(schema=schema))
    command.upgrade(config, "d37cbca84f22")
    assert set(inspect(engine).get_table_names(schema=schema)) == original_tables | {
        "student_notifications", "student_request_keys",
    }
    command.downgrade(config, "a6cb83b915df")
    assert set(inspect(engine).get_table_names(schema=schema)) == original_tables


def test_student_dashboard_migration_upgrades_and_downgrades(empty_schema_engine):
    from app.services.student_dashboard_service import overview, recent_mock_exams

    engine, schema = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    # Seed the status written by the original scorer, before the later status constraint.
    command.upgrade(config, "0f717e5d52e4")
    with engine.begin() as db:
        student_id = db.scalar(text("""
            INSERT INTO users (id, name, email, phone, password_hash, role, status,
                               phone_verified, email_verified, created_at, updated_at)
            VALUES (gen_random_uuid(), 'Student', 'student@example.com', '9000000001', 'fixture',
                    'student', 'active', true, true, now(), now())
            RETURNING id
        """))
        subject_id = db.scalar(text("""
            INSERT INTO subjects (id, name, code, is_free, is_active, display_order, created_at, updated_at)
            VALUES (gen_random_uuid(), 'Navigation', 'NAV', true, true, 1, now(), now())
            RETURNING id
        """))
        exam_id = db.scalar(text("""
            INSERT INTO mock_exams (id, subject_id, title, mock_attempt, duration_minutes, total_questions,
                                    passing_percentage, is_free, is_published, created_at, updated_at)
            VALUES (gen_random_uuid(), :subject_id, 'Navigation Mock', 1, 30, 20, 50, true, true, now(), now())
            RETURNING id
        """), {"subject_id": subject_id})
        db.execute(text("""
            INSERT INTO exam_attempts (id, exam_id, student_id, started_at, expires_at, submitted_at,
                                       score, percentage, status, created_at)
            VALUES (gen_random_uuid(), :exam_id, :student_id, now(), now() + interval '30 minutes', now(),
                    5, 50, 'submitted', now())
        """), {"exam_id": exam_id, "student_id": student_id})
    command.upgrade(config, "c48b69cd5dad")
    original_columns = {column["name"] for column in inspect(engine).get_columns("exam_attempts", schema=schema)}
    command.upgrade(config, "6de91a34bf20")
    inspector = inspect(engine)
    assert inspector.has_table("exam_schedules", schema=schema)
    assert "mentor_name" in {column["name"] for column in inspector.get_columns("mentorship_bookings", schema=schema)}
    assert {column["name"] for column in inspector.get_columns("exam_attempts", schema=schema)} == (
        original_columns | {"total_marks"}
    )
    with Session(engine) as db:
        assert overview(db, db.get(User, student_id))["mock_exams_taken"] == 1
        recent = recent_mock_exams(db, student_id, 10, 0)
        assert recent[0]["is_completed"] is True
        assert recent[0]["total_marks"] == 10
    command.downgrade(config, "c48b69cd5dad")
    inspector = inspect(engine)
    assert not inspector.has_table("exam_schedules", schema=schema)
    assert "mentor_name" not in {column["name"] for column in inspector.get_columns("mentorship_bookings", schema=schema)}
    assert {column["name"] for column in inspector.get_columns("exam_attempts", schema=schema)} == original_columns


def test_admin_notification_migration_preserves_access_request_and_read_timestamp(empty_schema_engine):
    engine, _ = empty_schema_engine
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    command.upgrade(config, "f324ad629dd2")
    with Session(engine) as db:
        admin_id = _insert_admin_at_f324(db)
        db.commit()
    command.upgrade(config, "14590fa20dad")

    notification_id, request_id = uuid.uuid4(), uuid.uuid4()
    with engine.begin() as db:
        super_admin_id = db.scalar(text("SELECT id FROM super_admins WHERE user_id = :id"), {"id": admin_id})
        db.execute(text("""
            INSERT INTO admin_access_requests (id, name, email) VALUES (:id, 'Applicant', 'applicant@example.com')
        """), {"id": request_id})
        read_at = db.scalar(text("""
            INSERT INTO admin_notifications (id, request_id, recipient_id, read_at)
            VALUES (:id, :request_id, :recipient_id, now()) RETURNING read_at
        """), {"id": notification_id, "request_id": request_id, "recipient_id": super_admin_id})

    command.upgrade(config, "head")
    with engine.connect() as db:
        row = db.execute(text("""
            SELECT recipient_id, event_type, entity_id, read_at FROM admin_notifications WHERE id = :id
        """), {"id": notification_id}).one()
        assert tuple(row) == (admin_id, "ADMIN_ACCESS_REQUEST_CREATED", request_id, read_at)

    command.downgrade(config, "14590fa20dad")
    with engine.connect() as db:
        row = db.execute(text("""
            SELECT recipient_id, request_id, read_at FROM admin_notifications WHERE id = :id
        """), {"id": notification_id}).one()
        assert tuple(row) == (super_admin_id, request_id, read_at)
