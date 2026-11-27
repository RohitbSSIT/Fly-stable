import unittest
from contextlib import nullcontext
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import MagicMock, Mock, patch

import jwt

from app.api.auth import login
from app.api.books import create_book
from app.api.deps import get_current_admin_user, get_db
from app.core.config import settings
from app.api.mock_exams import (
    mock_exam_question_router,
    mock_exams_router,
)
from app.api.questions import router as questions_router
from app.api.questions import question_options_router
from app.core.database import Base
from app.main import app
from app.models import Book, Module, StudentProfile
from app import promote_admin
from app.schemas.book import BookCreate, BookResponse
from app.schemas.subject import SubjectCreate
from app.services.otp_service import OTPVerification


class ApiWiringTests(unittest.TestCase):
    def test_api_routers_are_registered(self) -> None:
        paths = app.openapi()["paths"]

        self.assertTrue(
            {
                "/api/auth/signup",
                "/api/auth/login",
                "/api/students/{user_id}/profile",
                "/api/subjects/",
                "/api/subjects/{subject_id}/books",
                "/api/subjects/{subject_id}/books/{book_id}",
                "/api/books/{book_id}/modules",
                "/api/books/{book_id}/modules/{module_id}",
            }.issubset(paths)
        )
        # Old misspelled and duplicate routes must stay removed.
        for old_path in (
            "/api/subject/{subject_id}/books/",
            "/api/book/{book_id}/modules/",
            "/api/book/{book_id}modules/{module_id}",
            "/api/books/{book_id}",
        ):
            self.assertNotIn(old_path, paths)
        self.assertNotIn("/api/auth/register", paths)
        self.assertNotIn("/api/auth/registers", paths)
        self.assertEqual(
            paths["/api/auth/signup"]["post"]["operationId"],
            "signup_api_auth_signup_post",
        )

    def test_consolidated_routes_remain_registered(self) -> None:
        paths = app.openapi()["paths"]

        self.assertTrue(
            {
                "/api/question-options",
                "/api/mock-exam-questions",
                "/api/student/exam-attempts/{attempt_id}/answers",
                "/api/mentorship/bookings/me",
            }.issubset(paths)
        )

    def test_psychometric_routes_are_registered(self) -> None:
        paths = app.openapi()["paths"]
        self.assertIn("/api/admin/psychometric/assessments", paths)
        self.assertIn("/api/psychometric/assessments", paths)
        self.assertIn("/api/psychometric/webhook", paths)

    def test_psychometric_assessment_updates_are_registered(self) -> None:
        methods = app.openapi()["paths"][
            "/api/admin/psychometric/assessments/{assessment_id}"
        ]
        self.assertTrue({"put", "patch", "delete"}.issubset(methods))

    def test_question_and_mock_exam_routes_require_admin(self) -> None:
        for router in (
            questions_router,
            question_options_router,
            mock_exams_router,
            mock_exam_question_router,
        ):
            with self.subTest(prefix=router.prefix):
                self.assertTrue(
                    any(
                        dependency.dependency is get_current_admin_user
                        for dependency in router.dependencies
                    )
                )

    def test_signup_schema_exposes_student_profile_properties(self) -> None:
        openapi = app.openapi()
        response_schema = openapi["components"]["schemas"]["SignupResponse"]

        self.assertIn("student_profile", response_schema["properties"])
        nested_profile_schema = response_schema["properties"]["student_profile"]
        self.assertEqual(
            nested_profile_schema["$ref"],
            "#/components/schemas/StudentProfileResponse",
        )
        profile_properties = openapi["components"]["schemas"][
            "StudentProfileResponse"
        ]["properties"]
        self.assertTrue(
            {
                "id",
                "user_id",
                "profile_photo",
                "date_of_birth",
                "gender",
                "city",
                "state",
                "country",
                "aviation_goal",
                "student_id",
                "created_at",
                "updated_at",
            }.issubset(profile_properties)
        )

    def test_login_returns_a_token_accepted_by_auth_dependency(self) -> None:
        user_id = uuid4()
        user = SimpleNamespace(
            id=user_id,
            role="student",
            status="active",
            password_hash="stored-hash",
            email_verified=True,
            phone_verified=True,
        )
        db = Mock()
        db.scalar.return_value = user

        with patch("app.api.auth.password_hash.verify", return_value=True), patch("app.api.auth.rate_limit"):
            response = login(
                SimpleNamespace(
                    username="student@example.com",
                    password="valid-password",
                ),
                db,
            )

        claims = jwt.decode(
            response.access_token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        self.assertEqual(claims["sub"], str(user_id))
        self.assertIsNotNone(user.last_login_at)

    def test_book_is_created_under_the_subject_in_the_url(self) -> None:
        db = Mock()
        db.get.return_value = SimpleNamespace(is_active=True)
        db.scalar.return_value = 0  # no active books yet (the three-book limit)
        subject_id = uuid4()
        admin_id = uuid4()

        book = create_book(
            subject_id,
            BookCreate(name="  Flight Fundamentals  "),
            db=db,
            current_user=SimpleNamespace(id=admin_id),
        )

        self.assertEqual(book.name, "Flight Fundamentals")
        self.assertEqual(book.subject_id, subject_id)
        self.assertEqual(book.created_by, admin_id)
        self.assertFalse(book.is_free)
        db.commit.assert_called_once_with()

    def test_book_schema_uses_the_database_column_names(self) -> None:
        book = BookResponse.model_validate(
            SimpleNamespace(
                id=uuid4(),
                subject_id=uuid4(),
                name="Flight Fundamentals",
                description=None,
                display_order=1,
                is_active=True,
                is_free=False,
                created_at=datetime.now(timezone.utc),
                updated_at=datetime.now(timezone.utc),
            )
        )

        self.assertEqual(book.name, "Flight Fundamentals")
        self.assertNotIn("subject_id", BookCreate.model_fields)

    def test_database_dependency_closes_orm_session(self) -> None:
        session = MagicMock()

        with patch("app.core.database.SessionLocal", return_value=session):
            dependency = get_db()
            self.assertIs(next(dependency), session.__enter__.return_value)
            dependency.close()

        session.__exit__.assert_called_once()

    def test_admin_promotion_creates_a_separate_super_admin_account(self) -> None:
        session = Mock()
        session.scalar.return_value = None  # no administrator account with this email yet

        with (
            patch.object(promote_admin, "SessionLocal", return_value=nullcontext(session)),
            patch("sys.argv", ["promote_admin", " Owner@Example.com ", "--name", "Owner"]),
        ):
            promote_admin.main()

        admin, role = (call.args[0] for call in session.add.call_args_list)
        self.assertEqual(admin.__tablename__, "admin_users")
        self.assertEqual((admin.email, admin.name, admin.admin_role), ("owner@example.com", "Owner", "super_admin"))
        # Nobody knows the generated password: the owner sets one through the emailed setup code.
        self.assertFalse(admin.email_verified)
        self.assertEqual(role.__tablename__, "super_admins")
        self.assertEqual((role.user_id, role.is_active), (admin.id, True))
        session.commit.assert_called_once_with()

    def test_admin_promotion_refuses_an_existing_administrator(self) -> None:
        session = Mock()
        session.scalar.return_value = uuid4()

        with (
            patch.object(promote_admin, "SessionLocal", return_value=nullcontext(session)),
            patch("sys.argv", ["promote_admin", "owner@example.com"]),
            self.assertRaises(SystemExit),
        ):
            promote_admin.main()
        session.commit.assert_not_called()

    def test_subject_creation_requires_database_code(self) -> None:
        self.assertIn("code", SubjectCreate.model_fields)
        self.assertTrue(SubjectCreate.model_fields["code"].is_required())

    def test_models_and_services_are_connected(self) -> None:
        self.assertTrue(
            {"users", "student_profiles", "subjects", "books", "modules"}
            .issubset(Base.metadata.tables)
        )
        self.assertEqual(
            next(iter(StudentProfile.__table__.c.user_id.foreign_keys))
            .target_fullname,
            "users.id",
        )
        self.assertEqual(
            next(iter(Book.__table__.c.subject_id.foreign_keys))
            .target_fullname,
            "subjects.id",
        )
        # modules.book_id is also part of the composite key to its part.
        self.assertIn(
            "books.id",
            {fk.target_fullname for fk in Module.__table__.c.book_id.foreign_keys},
        )
        self.assertEqual(OTPVerification.__tablename__, "otp_verifications")


if __name__ == "__main__":
    unittest.main()
