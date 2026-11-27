"""Load demo data into a local development database.

    python -m app.seed_demo

Creates two verified test accounts, the Study Hub curriculum and question bank (from
app/seed_data, the content previously bundled in the frontend), one mock exam per subject,
subscription plans, mentorship purposes, the CX-3 rental product and the subject-wise mock
exam settings for each subject. Safe to re-run:
anything that already exists is left alone. Refuses to run unless APP_ENV=development.
"""

import json
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import password_hash
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import IST
from app.services.subject_mock_exam_service import defaults_for
from app.models import (
    AdminUser,
    SuperAdmin,
    Book,
    MentorshipPurpose,
    MockExam,
    MockExamConfiguration,
    MockExamQuestion,
    Module,
    ModuleContentBlock,
    Question,
    QuestionOption,
    RentalProduct,
    StudentProfile,
    Subject,
    SubscriptionPlan,
    User,
)
from app.models.question import SECTION_MOCK_EXAM, SECTION_PRACTICE

DATA_DIR = Path(__file__).parent / "seed_data"

# Development-only accounts (the same ones the frontend's former local test mode used).
ACCOUNTS = (
    ("Fly Stable Admin", "admin.demo@example.com", "9000000001", "FlyAdmin@123", "admin"),
    ("Demo Student", "student.demo@example.com", "9000000002", "FlyStudent@123", "student"),
)
# Air Regulations is free; elsewhere the first module of every book is a free sample.
FREE_SUBJECTS = {"air-reg"}
FREE_EXAM_SUBJECTS = {"air-reg", "rt"}
EXAM_SIZE = 20

PLANS = (
    ("PRO-MONTHLY", "Pro Monthly", "Full Study Hub, practice and mock exams for 30 days.", "499.00", 30, 7),
    ("PRO-QUARTERLY", "Pro Quarterly", "Everything in Pro, billed every 90 days.", "1299.00", 90, 0),
)
MENTORSHIP_PURPOSES = (
    ("Career Guidance", "Guidance about aviation career opportunities and career planning.", "1500.00"),
    ("Interview Preparation", "Mock airline interviews with feedback on technical and HR rounds.", "1800.00"),
    ("Professional Development", "Study planning and exam strategy for DGCA papers and beyond.", "900.00"),
)


def _accounts(db: Session) -> None:
    now = datetime.now(IST)
    for name, email, phone, password, role in ACCOUNTS:
        if role == "admin":
            # Administrators have their own table, apart from student accounts.
            if db.scalar(select(AdminUser.id).where(AdminUser.email == email)):
                continue
            admin = AdminUser(
                name=name,
                email=email,
                phone=phone,
                password_hash=password_hash.hash(password),
                admin_role="super_admin",
                status="active",
                email_verified=True,
            )
            db.add(admin)
            db.flush()
            db.add(SuperAdmin(user_id=admin.id, is_active=True))
            print(f"  account  {email} / {password} (super admin)")
            continue
        if db.scalar(select(User.id).where(User.email == email)):
            continue
        user = User(
            name=name,
            email=email,
            phone=phone,
            password_hash=password_hash.hash(password),
            role=role,
            status="active",
            email_verified=True,
            phone_verified=True,
        )
        db.add(user)
        db.flush()
        db.add(StudentProfile(user_id=user.id, created_at=now, updated_at=now))
        print(f"  account  {email} / {password} ({role})")


def _books_of(subject: dict) -> list[tuple[str, str | None, list[dict]]]:
    """(name, description, chapters) per book: a part, or a provider's whole series."""
    if subject.get("subModules"):
        return [
            (sm["name"], sm.get("provider"), [ch for part in sm["parts"] for ch in part["chapters"]])
            for sm in subject["subModules"]
        ]
    return [(part["title"], None, part["chapters"]) for part in subject.get("parts", [])]


def _curriculum(db: Session) -> dict[str, tuple[Subject, dict[str, Module]]]:
    data = json.loads((DATA_DIR / "curriculum.json").read_text(encoding="utf-8"))
    seeded: dict[str, tuple[Subject, dict[str, Module]]] = {}
    for order, item in enumerate(data["subjects"]):
        code = item["id"].upper()
        subject = db.scalar(select(Subject).where(Subject.code == code))
        modules: dict[str, Module] = {}
        if subject is None:
            subject = Subject(
                name=item["name"],
                code=code,
                description=item.get("description"),
                display_order=order,
                is_active=True,
            )
            db.add(subject)
            db.flush()
            for book_order, (name, description, chapters) in enumerate(_books_of(item)):
                # Free books: each chapter's own Free/Paid flag applies (a paid book would lock the free samples).
                book = Book(
                    subject_id=subject.id, name=name, description=description, display_order=book_order,
                    is_active=True, is_free=True,
                )
                db.add(book)
                db.flush()
                for module_order, chapter in enumerate(chapters):
                    module = Module(
                        book_id=book.id,
                        title=chapter["title"],
                        display_order=module_order,
                        is_free=module_order == 0 or item["id"] in FREE_SUBJECTS,
                        is_published=True,
                    )
                    db.add(module)
                    db.flush()
                    modules[chapter["id"]] = module
                    if chapter.get("legacyId"):
                        modules[chapter["legacyId"]] = module
                    if chapter["id"] in data["contents"]:
                        db.add(
                            ModuleContentBlock(
                                module_id=module.id,
                                content_type="text",
                                content_text=data["contents"][chapter["id"]],
                                display_order=0,
                                is_published=True,
                            )
                        )
            print(f"  subject  {subject.name}: {len(set(m.id for m in modules.values()))} modules")
        seeded[item["id"]] = (subject, modules)
    return seeded


def _questions(db: Session, seeded: dict[str, tuple[Subject, dict[str, Module]]]) -> dict[str, list[Question]]:
    """Demo questions for both question sets: MCQ Practice and the Mock Exam bank are separate,
    so each demo question is added once to each set. Returns the Mock Exam questions."""
    if db.scalar(select(Question.id).limit(1)):
        return {}
    by_subject: dict[str, list[Question]] = {}
    for item in json.loads((DATA_DIR / "questions.json").read_text(encoding="utf-8")):
        subject, modules = seeded.get(item["subjectId"], (None, {}))
        module = modules.get(str(item["chapterId"]))
        if module is None or len(item["options"]) > 4:
            continue
        for section in (SECTION_PRACTICE, SECTION_MOCK_EXAM):
            question = Question(
                section=section,
                subject_id=subject.id,
                book_id=module.book_id,
                module_id=module.id,
                question_text=item["text"],
                explanation=item.get("explanation"),
                difficulty="medium",
                is_free=module.is_free,
                is_active=True,
            )
            db.add(question)
            db.flush()
            db.add_all(
                QuestionOption(
                    question_id=question.id,
                    option_text=text,
                    option_key="ABCD"[index],
                    is_correct=index == item["correctIndex"],
                    display_order=index,
                )
                for index, text in enumerate(item["options"])
            )
        by_subject.setdefault(item["subjectId"], []).append(question)
    print(f"  questions {sum(len(q) for q in by_subject.values())} per question set (practice, mock exam)")
    return by_subject


def _exams(db: Session, seeded: dict, questions: dict[str, list[Question]]) -> None:
    for key, pool in questions.items():
        subject = seeded[key][0]
        paper = pool[:EXAM_SIZE]
        exam = MockExam(
            subject_id=subject.id,
            title=f"{subject.name} Mock Test 1",
            description=f"{len(paper)} questions from the {subject.name} question bank.",
            duration_minutes=max(10, len(paper) * 90 // 60),
            total_questions=len(paper),
            passing_percentage=Decimal("70"),
            is_free=key in FREE_EXAM_SUBJECTS,
            is_published=True,
        )
        db.add(exam)
        db.flush()
        db.add_all(
            MockExamQuestion(exam_id=exam.id, question_id=question.id, question_order=order)
            for order, question in enumerate(paper)
        )
        print(f"  exam     {exam.title} ({'free' if exam.is_free else 'paid'})")


def _catalogue(db: Session) -> None:
    for code, name, description, price, days, trial in PLANS:
        if not db.scalar(select(SubscriptionPlan.id).where(SubscriptionPlan.code == code)):
            db.add(
                SubscriptionPlan(
                    code=code,
                    name=name,
                    description=description,
                    price=Decimal(price),
                    duration_days=days,
                    trial_days=trial,
                    is_active=True,
                )
            )
            print(f"  plan     {name} ₹{price}")

    if not db.scalar(select(MentorshipPurpose.id).limit(1)):
        for name, description, price in MENTORSHIP_PURPOSES:
            db.add(MentorshipPurpose(name=name, description=description, price=Decimal(price), is_active=True))
            print(f"  purpose  {name} ₹{price}")

    if not db.scalar(select(RentalProduct.id).where(RentalProduct.product_code == "CX3-ASA")):
        db.add(
            RentalProduct(
                product_code="CX3-ASA",
                name="ASA CX-3 Flight Computer",
                description="The electronic flight computer approved for DGCA navigation exams.",
                category="Flight computer",
                price_per_day=Decimal("150.00"),
                security_deposit=Decimal("3000.00"),
                deposit_required=True,
                quantity=10,
                available_quantity=10,
                condition="Excellent",
                status="active",
            )
        )
        print("  rental   ASA CX-3 Flight Computer")


def _mock_exam_configurations(db: Session, seeded: dict) -> None:
    """Default subject-wise mock exam settings for subjects that have none yet."""
    for subject, _ in seeded.values():
        if db.scalar(select(MockExamConfiguration.id).where(MockExamConfiguration.subject_id == subject.id)):
            continue
        per_book, total_questions, duration_minutes = defaults_for(subject)
        db.add(
            MockExamConfiguration(
                subject_id=subject.id,
                per_book=per_book,
                total_questions=total_questions,
                duration_minutes=duration_minutes,
                is_active=True,
            )
        )
        print(f"  mock exam {subject.name}: {total_questions} questions, {duration_minutes} minutes")


def main() -> None:
    if settings.APP_ENV != "development":
        raise SystemExit("Refusing to seed: demo data is only for APP_ENV=development.")
    with SessionLocal() as db:
        print("Seeding demo data...")
        _accounts(db)
        seeded = _curriculum(db)
        _exams(db, seeded, _questions(db, seeded))
        _mock_exam_configurations(db, seeded)
        _catalogue(db)
        db.commit()
    print("Done.")


if __name__ == "__main__":
    main()
