from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr

from app.schemas.mentorship import MentorshipBookingResponse
from app.schemas.payment import PaymentResponse
from app.schemas.practice import StudyProgressResponse, SubjectPerformance
from app.schemas.psychometric import AssessmentResultMetrics, StoredAssessmentType
from app.schemas.rental import RentalOrderResponse
from app.schemas.student import StudentProfileResponse
from app.schemas.subscription import PlanResponse, SubscriptionResponse

AccountStatus = Literal["active", "inactive", "suspended"]
SubscriptionStatus = Literal["active", "upcoming", "expired", "cancelled", "none"]
StudentSort = Literal["created_at", "name", "email", "phone", "status", "student_id"]
SortOrder = Literal["asc", "desc"]
StudentRentalStatus = Literal["all", "none", "pending", "confirmed", "shipped", "returned", "approved", "rejected", "cancelled"]
AssessmentActivity = Literal["any", "none", "in_progress", "completed"]
AnalyticsGranularity = Literal["day", "week", "month"]


class SettlementSummary(BaseModel):
    status: Literal["unavailable"]
    refunded_amount: Decimal
    refunded_payments: int
    detail: str


class RevenueSummary(BaseModel):
    currency: Literal["INR"] = "INR"
    total_collected: Decimal
    month_to_date_collected: Decimal
    collected_payments: int
    verification_status: Literal["verified", "incomplete", "no_collections"]
    unverified_paid_records: int
    settlement_summary: SettlementSummary


class FleetReadiness(BaseModel):
    registered_students: int
    online_now: int | None = None
    daily_active_users: int
    weekly_active_users: int
    monthly_active_users: int
    dau_mau_percentage: float | None


class MissionDuration(BaseModel):
    average_learning_session_seconds: float | None = None
    average_mock_exam_seconds: float | None
    average_flight_deck_session_seconds: float | None = None
    mock_exam_sample_count: int


class TelemetryPoint(BaseModel):
    date: date
    label: str
    registrations: int
    active_students: int
    activity_events: int


class GrowthTelemetry(BaseModel):
    start_date: date
    end_date: date
    granularity: AnalyticsGranularity
    timezone: Literal["Asia/Kolkata"] = "Asia/Kolkata"
    activity_sources: list[str]
    points: list[TelemetryPoint]


class ServiceDiagnostic(BaseModel):
    status: Literal["operational", "degraded", "unavailable"]
    response_time_ms: float | None = None
    detail: str
    last_verified_at: datetime | None = None


class SystemDiagnostics(BaseModel):
    backend_api: ServiceDiagnostic
    postgresql: ServiceDiagnostic
    authentication: ServiceDiagnostic
    payment_integration: ServiceDiagnostic
    notification_service: ServiceDiagnostic
    rental_service: ServiceDiagnostic

class AdminOverviewResponse(BaseModel):
    students: int
    active_subscriptions: int
    published_exams: int
    live_mock_exams: int
    active_questions: int
    pending_rentals: int
    pending_bookings: int
    paid_payments: int
    revenue: Decimal
    as_of: datetime
    revenue_summary: RevenueSummary
    fleet_readiness: FleetReadiness
    mission_duration: MissionDuration
    growth_telemetry: GrowthTelemetry
    system_diagnostics: SystemDiagnostics


class AdminStudentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    student_id: str | None = None
    name: str
    email: EmailStr
    phone: str
    status: str
    email_verified: bool
    phone_verified: bool
    created_at: datetime
    last_login_at: datetime | None


class AdminStudentDirectoryItem(AdminStudentResponse):
    subscription_status: SubscriptionStatus
    latest_rental_status: str | None
    assessment_attempts: int
    last_assessment_at: datetime | None


class StudentStatusUpdate(BaseModel):
    status: AccountStatus


class AdminStudentSubscription(SubscriptionResponse):
    plan: PlanResponse
    duration_months: int | None
    effective_status: SubscriptionStatus


class AdminStudentSubscriptions(BaseModel):
    current_plan: AdminStudentSubscription | None
    history: list[AdminStudentSubscription]
    payment_history: list[PaymentResponse]


class AdminStudentExamResult(BaseModel):
    attempt_id: UUID
    exam_name: str
    subject_name: str
    status: str
    total_questions: int
    correct_answers: int | None
    incorrect_answers: int | None
    total_marks: int
    marks_obtained: int | None
    percentage: Decimal | None
    exam_date: datetime


class AdminStudentPsychometricResult(AssessmentResultMetrics):
    status: str
    score: Decimal | None
    max_score: Decimal | None
    report: dict[str, Any] | None


class AdminStudentPsychometricAttempt(BaseModel):
    attempt_id: UUID
    assessment_id: UUID
    assessment_name: str
    assessment_type: StoredAssessmentType
    status: str
    completion_status: Literal["in_progress", "pending", "completed"]
    started_at: datetime
    submitted_at: datetime | None
    completed_at: datetime | None
    result: AdminStudentPsychometricResult | None


class NamedRecord(BaseModel):
    id: UUID
    name: str


class AdminStudentModuleProgress(StudyProgressResponse):
    module_name: str
    book_id: UUID
    subject_id: UUID


class AdminStudentStudyActivity(BaseModel):
    practice_answers: int
    last_practice_at: datetime | None
    last_module_access_at: datetime | None


class AdminStudentLearning(BaseModel):
    enrolled_courses: list[NamedRecord] | None = None
    selected_subjects: list[NamedRecord] | None = None
    studied_books: list[NamedRecord]
    studied_subjects: list[NamedRecord]
    module_progress: list[AdminStudentModuleProgress]
    completed_modules: list[UUID]
    study_activity: AdminStudentStudyActivity
    subject_performance: list[SubjectPerformance]
    exam_results: list[AdminStudentExamResult]


class AdminStudentMentorship(BaseModel):
    assigned_tutor: NamedRecord | None = None
    bookings: list[MentorshipBookingResponse]


class AdminStudentDetails(AdminStudentResponse):
    profile: StudentProfileResponse | None
    rentals: list[RentalOrderResponse]
    subscriptions: AdminStudentSubscriptions
    mock_exams: list[AdminStudentExamResult]
    psychometric_tests: list[AdminStudentPsychometricAttempt]
    physics_assessment_history: list[AdminStudentPsychometricAttempt]
    mathematics_assessment_history: list[AdminStudentPsychometricAttempt]
    personality_assessment_history: list[AdminStudentPsychometricAttempt]
    learning_progress: AdminStudentLearning
    mentorship: AdminStudentMentorship
