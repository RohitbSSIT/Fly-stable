"""
Shared pytest setup for the Fly Stable backend.

How the test database works
---------------------------
* Tests that need PostgreSQL use the database in the TEST_DATABASE_URL
  environment variable, for example:
      postgresql+pg8000://postgres:<password>@localhost:5432/flystable_test
* Safety rules (checked before anything connects):
    - the database name must end with "_test";
    - the host must not be an AWS RDS host;
    - it must not be the same database as DB_HOST/DB_NAME in your .env.
* Every test runs inside one database transaction that is ROLLED BACK at
  the end. Nothing a test creates is kept, and nothing is dropped or
  truncated.
* When TEST_DATABASE_URL is not set, database tests are skipped and the
  plain unit tests still run.

External services
-----------------
SMS, email and Razorpay are never called. OTP codes are captured in the
`otp_outbox` fixture instead.
"""

import os
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest
from dotenv import dotenv_values
from sqlalchemy.engine import make_url

PROJECT_ROOT = Path(__file__).resolve().parents[1]
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "").strip()


# =========================================================
# 1. SAFETY CHECK FOR THE TEST DATABASE URL
# =========================================================

def _test_database_problem(url: str) -> str | None:
    """Return a reason why `url` is unsafe, or None when it is safe."""
    try:
        parsed = make_url(url)
    except Exception:
        return "TEST_DATABASE_URL is not a valid SQLAlchemy URL."

    if not parsed.drivername.startswith("postgresql"):
        return "TEST_DATABASE_URL must point to PostgreSQL."
    if not parsed.database or not parsed.database.endswith("_test"):
        return "The test database name must end with '_test'."
    if parsed.host and "rds.amazonaws.com" in parsed.host.lower():
        return "The test database must not be on AWS RDS."

    # Compare with the real database configured in .env.
    real = dotenv_values(PROJECT_ROOT / ".env")
    if (
        real.get("DB_HOST")
        and (parsed.host or "").lower() == real["DB_HOST"].strip().lower()
        and parsed.database == (real.get("DB_NAME") or "").strip()
    ):
        return "TEST_DATABASE_URL points to the same database as .env."
    return None


TEST_DATABASE_PROBLEM = (
    _test_database_problem(TEST_DATABASE_URL) if TEST_DATABASE_URL else None
)
if TEST_DATABASE_PROBLEM:
    # Stop the whole test run instead of risking the wrong database.
    raise pytest.UsageError(f"Unsafe TEST_DATABASE_URL: {TEST_DATABASE_PROBLEM}")


# =========================================================
# 2. TEST ENVIRONMENT (set BEFORE the app is imported)
# =========================================================
# Values in os.environ win over values in .env, so the app below can never
# read the real DB host, secrets or SMTP/Twilio/Razorpay keys during tests.

if TEST_DATABASE_URL:
    _parsed = make_url(TEST_DATABASE_URL)
    _db_env = {
        "DB_HOST": _parsed.host or "localhost",
        "DB_PORT": str(_parsed.port or 5432),
        "DB_NAME": _parsed.database,
        "DB_USER": _parsed.username or "postgres",
        "DB_PASSWORD": _parsed.password or "",
    }
else:
    # Unreachable address: any accidental connection fails immediately.
    _db_env = {
        "DB_HOST": "127.0.0.1",
        "DB_PORT": "9",
        "DB_NAME": "no_database_configured_test",
        "DB_USER": "nobody",
        "DB_PASSWORD": "",
    }

os.environ.update(
    {
        **_db_env,
        "DATABASE_URL": "",
        "DB_SSLMODE": "disable",
        "APP_ENV": "development",
        "OTP_DELIVERY_MODE": "console",
        "OTP_HASH_SECRET": "test-otp-hash-secret-" + "x" * 32,
        "JWT_SECRET_KEY": "test-jwt-secret-key-" + "x" * 32,
        "JWT_ALGORITHM": "HS256",
        "SMTP_HOST": "",
        "SMTP_USER": "",
        "SMTP_PASSWORD": "",
        "SMTP_FROM": "",
        "TWILIO_ACCOUNT_SID": "",
        "TWILIO_AUTH_TOKEN": "",
        "TWILIO_FROM_NUMBER": "",
        "RAZORPAY_KEY_ID": "",
        "RAZORPAY_KEY_SECRET": "",
    }
)

# The app is imported only after the environment above is in place.
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.api.auth as auth_api  # noqa: E402
import app.core.database as database  # noqa: E402
import app.services.otp_service as otp_service  # noqa: E402
from app.core.timezone import IST  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    AdminUser,
    SuperAdmin,
    Book,
    Entitlement,
    ExamAttempt,
    MockExam,
    MockExamQuestion,
    Module,
    ModuleContentBlock,
    News,
    Order,
    OrderItem,
    Payment,
    Question,
    QuestionOption,
    RentalProduct,
    StudentProfile,
    StudyMaterial,
    Subject,
    User,
)

from tests.helpers import DEFAULT_PASSWORD, auth_headers  # noqa: E402


# =========================================================
# 3. DATABASE FIXTURES
# =========================================================

@pytest.fixture(scope="session")
def db_engine():
    """One engine for the whole run. Creates missing tables only."""
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set; database tests skipped.")

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    # create_all only creates tables that do not exist yet. It never drops.
    database.Base.metadata.create_all(engine)
    # Start from empty tables, like the unittest harness (tests/postgres_support.py) does before each
    # test: rows committed by an earlier run (for example the unittest suite on the same database)
    # would otherwise leak into platform-wide totals. Safe: TEST_DATABASE_URL passed the checks above
    # (its name ends with "_test" and it is not the database in .env).
    with engine.begin() as connection:
        tables = connection.execute(text(
            "SELECT string_agg(quote_ident(tablename), ', ') FROM pg_tables "
            "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
        )).scalar_one()
        if tables:
            connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(db_engine):
    """
    A session wrapped in an outer transaction.

    The app calls db.commit() and db.rollback(). With
    join_transaction_mode="create_savepoint" those only touch a SAVEPOINT,
    so the outer transaction can still undo everything at the end.
    """
    connection = db_engine.connect()
    outer_transaction = connection.begin()
    session = Session(
        bind=connection,
        join_transaction_mode="create_savepoint",
        autoflush=False,
    )
    try:
        yield session
    finally:
        session.close()
        outer_transaction.rollback()
        connection.close()


@pytest.fixture
def otp_outbox(monkeypatch):
    """
    Capture OTP codes instead of sending SMS or email.

    Each entry: {"channel": "phone"|"email"|"reset_email", "to": ..., "code": ...}
    """
    sent: list[dict] = []

    # _deliver is the single place OTP codes leave the service (SMS, email or console).
    def capture(channel, purpose, destination, code):
        kind = "phone" if channel == "phone" else "reset_email" if purpose == "reset" else "email"
        sent.append({"channel": kind, "to": destination, "code": code})

    monkeypatch.setattr(otp_service, "_deliver", capture)
    return sent


@pytest.fixture
def block_external_services(monkeypatch):
    """Fail loudly if any test tries to reach SMTP, Twilio or Razorpay."""
    import razorpay

    import app.core.email as email_module
    import app.core.sms as sms_module

    def forbidden(*args, **kwargs):
        raise AssertionError("Tests must not call external services.")

    monkeypatch.setattr(email_module, "_send_email", forbidden)
    monkeypatch.setattr(sms_module, "send_phone_otp", forbidden)
    monkeypatch.setattr(otp_service, "send_phone_otp", forbidden)
    monkeypatch.setattr(razorpay, "Client", forbidden)


@pytest.fixture
def client(db_session, db_engine, otp_outbox, block_external_services, monkeypatch):
    """FastAPI test client that uses the rolled-back test session."""

    def override_get_db():
        yield db_session

    app.dependency_overrides[database.get_db] = override_get_db

    def no_real_sessions(*args, **kwargs):
        raise AssertionError("Tests must use the test session only.")

    monkeypatch.setattr(database, "SessionLocal", no_real_sessions)
    monkeypatch.setattr(database, "engine", db_engine)

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


# =========================================================
# 4. USERS AND LOGIN HEADERS
# =========================================================

@pytest.fixture
def make_user(db_session):
    """Create a user directly in the test database."""

    def _make_user(
        role: str = "student",
        *,
        email: str | None = None,
        phone: str | None = None,
        password: str = DEFAULT_PASSWORD,
        verified: bool = True,
        status: str = "active",
        name: str = "Test User",
    ) -> User:
        user = User(
            name=name,
            email=email or f"user-{uuid4().hex[:12]}@example.com",
            phone=phone or f"9{uuid4().int % 10**9:09d}",
            password_hash=auth_api.password_hash.hash(password),
            role=role,
            phone_verified=verified,
            email_verified=verified,
            status=status,
        )
        db_session.add(user)
        db_session.commit()
        return user

    return _make_user


@pytest.fixture
def admin_user(db_session):
    """A Super Admin account (administrators are kept in admin_users, apart from students)."""
    user = AdminUser(
        name="Admin User",
        email=f"admin-{uuid4().hex[:12]}@example.com",
        phone=f"8{uuid4().int % 10**9:09d}",
        password_hash=auth_api.password_hash.hash(DEFAULT_PASSWORD),
        admin_role="super_admin",
        email_verified=True,
    )
    db_session.add(user)
    db_session.flush()
    db_session.add(SuperAdmin(user_id=user.id, is_active=True))
    db_session.commit()
    return user


@pytest.fixture
def student_user(make_user):
    return make_user("student", name="Student One")


@pytest.fixture
def other_student(make_user):
    return make_user("student", name="Student Two")


@pytest.fixture
def admin_headers(admin_user):
    return auth_headers(admin_user)


@pytest.fixture
def student_headers(student_user):
    return auth_headers(student_user)


@pytest.fixture
def other_student_headers(other_student):
    return auth_headers(other_student)


# =========================================================
# 5. TEST DATA FACTORY
# =========================================================

class Factory:
    """
    Small helpers that insert ready-to-use rows.

    Example:
        subject = factory.subject()
        book = factory.book(subject)
        module = factory.module(book, is_published=True)
    """

    def __init__(self, db: Session):
        self.db = db

    def _save(self, obj):
        self.db.add(obj)
        self.db.commit()
        return obj

    # ---------- Learning ----------
    def subject(self, **values) -> Subject:
        data = {
            "name": "Air Navigation",
            "code": f"SUB-{uuid4().hex[:8].upper()}",
            "display_order": 0,
            "is_active": True,
        }
        return self._save(Subject(**(data | values)))

    def book(self, subject: Subject, **values) -> Book:
        data = {"subject_id": subject.id, "name": "Book One", "display_order": 1}
        return self._save(Book(**(data | values)))

    def module(self, book: Book, **values) -> Module:
        data = {
            "book_id": book.id,
            "title": "Module One",
            "display_order": 1,
            "is_free": False,
            "is_published": True,
        }
        return self._save(Module(**(data | values)))

    def content_block(self, module: Module, **values) -> ModuleContentBlock:
        data = {
            "module_id": module.id,
            "content_type": "text",
            "title": "Lesson text",
            "content_text": "Lift opposes weight.",
            "display_order": 1,
            "is_published": True,
        }
        return self._save(ModuleContentBlock(**(data | values)))

    def study_material(self, module: Module, **values) -> StudyMaterial:
        data = {
            "module_id": module.id,
            "title": "Notes PDF",
            "content_type": "pdf",
            "file_url": "https://files.example.com/notes.pdf",
            "display_order": 1,
            "is_published": True,
        }
        return self._save(StudyMaterial(**(data | values)))

    # ---------- MCQ and exams ----------
    def question(self, module: Module, correct: str = "B", **values) -> Question:
        book = self.db.get(Book, module.book_id)
        data = {
            "section": "practice",
            "subject_id": book.subject_id,
            "book_id": book.id,
            "module_id": module.id,
            "question_text": "What does an altimeter measure?",
            "explanation": "It measures altitude using air pressure.",
            "difficulty": "easy",
        }
        question = self._save(Question(**(data | values)))
        for order, key in enumerate("ABCD", start=1):
            self.db.add(
                QuestionOption(
                    question_id=question.id,
                    option_key=key,
                    option_text=f"Option {key}",
                    is_correct=(key == correct),
                    display_order=order,
                )
            )
        self.db.commit()
        return question

    def options(self, question: Question) -> dict[str, QuestionOption]:
        rows = self.db.query(QuestionOption).filter_by(question_id=question.id)
        return {row.option_key: row for row in rows}

    def exam(self, subject: Subject, questions=(), **values) -> MockExam:
        data = {
            "subject_id": subject.id,
            "title": "Navigation Mock 1",
            "duration_minutes": 30,
            "total_questions": max(len(questions), 1),
            "passing_percentage": Decimal("50.00"),
            "is_published": True,
            "mock_attempt": 1,
        }
        exam = self._save(MockExam(**(data | values)))
        for order, question in enumerate(questions, start=1):
            self.db.add(
                MockExamQuestion(
                    exam_id=exam.id, question_id=question.id, question_order=order
                )
            )
        self.db.commit()
        return exam

    def attempt(self, exam: MockExam, student: User, **values) -> ExamAttempt:
        # Every attempt has a deadline (exam duration from the start), as the app sets it.
        started_at = values.pop("started_at", datetime.now(IST))
        data = {
            "exam_id": exam.id, "student_id": student.id, "status": "in_progress",
            "started_at": started_at, "expires_at": started_at + timedelta(minutes=exam.duration_minutes),
        }
        return self._save(ExamAttempt(**(data | values)))

    # ---------- Rentals ----------
    def rental_product(self, **values) -> RentalProduct:
        data = {
            "product_code": f"RP-{uuid4().hex[:8].upper()}",
            "name": "Flight Headset",
            "price_per_day": Decimal("100.00"),
            "security_deposit": Decimal("500.00"),
            "quantity": 5,
            "available_quantity": 5,
            "status": "active",
        }
        data.update(values)
        data.setdefault("deposit_required", data["security_deposit"] > 0)
        return self._save(RentalProduct(**data))

    # ---------- Orders, payments, access ----------
    def order(self, user: User, amount: str = "999.00", **values) -> Order:
        data = {
            "user_id": user.id,
            "order_number": f"ORD-{uuid4().hex[:10].upper()}",
            "total_amount": Decimal(amount),
            "status": "pending",
        }
        order = self._save(Order(**(data | values)))
        self._save(
            OrderItem(
                order_id=order.id,
                item_type="mentorship",
                item_id=uuid4(),
                quantity=1,
                unit_price=Decimal(amount),
                total_amount=Decimal(amount),
            )
        )
        return order

    def payment(self, order: Order, **values) -> Payment:
        data = {
            "order_id": order.id,
            "user_id": order.user_id,
            "provider": "razorpay",
            "provider_order_id": f"order_test_{uuid4().hex[:12]}",
            "amount": order.total_amount,
            "status": "pending",
        }
        return self._save(Payment(**(data | values)))

    def entitlement(self, user: User, **values) -> Entitlement:
        data = {
            "user_id": user.id,
            "item_type": "subject",
            "item_id": uuid4(),
            "source": "admin",
            "status": "active",
        }
        return self._save(Entitlement(**(data | values)))

    def news(self, **values) -> News:
        data = {
            "title": "New DGCA circular",
            "slug": f"news-{uuid4().hex[:10]}",
            "content": "Full article text.",
            "status": "published",
            "published_at": datetime.now(IST) - timedelta(hours=1),
        }
        return self._save(News(**(data | values)))

    def profile(self, user: User, **values) -> StudentProfile:
        return self._save(StudentProfile(user_id=user.id, **values))


@pytest.fixture
def factory(db_session) -> Factory:
    return Factory(db_session)
