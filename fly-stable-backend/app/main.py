import logging
import re
import time
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.logging import configure_logging, request_id_var
from app.core.database import pending_migrations, test_database_connection

from app.api.admin import router as admin_router
from app.api.admin_access import router as admin_access_router
from app.api.student_notifications import router as student_notifications_router
from app.api.auth import otp_router, router as auth_router
from app.api.students import router as students_router
from app.api.subjects import router as subjects_router
from app.api.books import router as books_router
from app.api.modules import router as modules_router
from app.api.parts import router as parts_router
from app.api.module_content import router as module_content_router
from app.api.study_materials import router as study_materials_router
from app.api.questions import (
    question_options_router,
    router as questions_router,
)
from app.api.mock_exams import (
    mock_exam_question_router,
    router as mock_exams_router,
)
from app.api.exam_attempts import (
    exam_answer_router,
    exam_attempt_router,
    student_mock_exam_router,
)
from app.api.mentorship import router as mentorship_router
from app.api.psychometric import (
    admin_router as psychometric_admin_router,
    provider_router as psychometric_provider_router,
    student_router as psychometric_student_router,
)
from app.api.rentals import admin_rentals_router, router as rentals_router
from app.api.news import router as news_router
from app.api.practice import router as practice_router
from app.api.orders import router as orders_router
from app.api.payments import router as payments_router
from app.api.entitlement import router as entitlements_router
from app.api.storage import router as storage_router
from app.api.subscriptions import router as subscriptions_router
from app.api.subject_mock_exams import (
    admin_router as subject_mock_exam_admin_router,
    student_router as subject_mock_exam_student_router,
)
from app.api.referrals import router as referrals_router
from app.api.referrals import admin as admin_referrals_router
from app.api.analytics import router as analytics_router


configure_logging()
logger = logging.getLogger(__name__)
access_logger = logging.getLogger("app.access")

# A caller-supplied X-Request-ID is kept (e.g. from a load balancer) only if it looks like an ID.
_REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{8,64}")

IS_PRODUCTION = settings.APP_ENV == "production"

# PostgreSQL codes for a missing table or column: the schema is behind the code.
_SCHEMA_ERRORS = {"42P01", "42703"}
_MIGRATE_HINT = "run `python -m alembic upgrade head`"


def check_database_schema() -> None:
    """Log at startup when the database is unreachable or its migrations are not applied."""
    # Alembic's own INFO lines ("Context impl ...") are noise in the API log.
    logging.getLogger("alembic").setLevel(logging.WARNING)
    try:
        current, head = pending_migrations()
    except SQLAlchemyError as error:
        logger.warning("Database not reachable at startup (%s): check the DB_* / DATABASE_URL settings.", type(error).__name__)
        return
    if current != head:
        logger.warning(
            "Database schema is at revision %s but the code needs %s: %s.", current or "none (empty database)", head, _MIGRATE_HINT
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    await run_in_threadpool(check_database_schema)
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Fly Stable API",
    description="Authentication, student, and learning-content APIs for Fly Stable.",
    # The interactive API docs expose every route and schema; keep them off in production.
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)

allowed_hosts = [host.strip() for host in settings.ALLOWED_HOSTS.split(",") if host.strip()]
if allowed_hosts and allowed_hosts != ["*"]:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)

@app.middleware("http")
async def request_context(request: Request, call_next):
    """Tag the request with an ID (logs and the X-Request-ID header) and write one access-log line."""
    incoming = request.headers.get("X-Request-ID", "")
    request_id = incoming if _REQUEST_ID.fullmatch(incoming) else uuid4().hex
    token = request_id_var.set(request_id)
    started = time.perf_counter()
    try:
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("Unhandled error on %s %s", request.method, request.url.path)
            response = JSONResponse(
                status_code=500,
                content={"detail": "Something went wrong. Please try again.", "request_id": request_id},
            )
        response.headers["X-Request-ID"] = request_id
        duration_ms = round((time.perf_counter() - started) * 1000, 1)
        # The path only: query strings can carry search terms or one-time values.
        access_logger.info(
            "%s %s %s %.1fms",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
            extra={"method": request.method, "path": request.url.path, "status": response.status_code, "duration_ms": duration_ms},
        )
        return response
    finally:
        request_id_var.reset(token)


# Added after the request-context middleware so CORS headers also reach its 500 responses.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in settings.CORS_ORIGINS.split(",")
        if origin.strip()
    ],
    # Credentials carry the httpOnly refresh cookie; X-Requested-With is the CSRF header.
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Requested-With", "X-Request-ID"],
    # Lets the web app show the request ID as an error reference.
    expose_headers=["X-Request-ID", "X-Total-Count", "X-Limit", "X-Offset"],
)


# Register each router once.
for router in (
    auth_router,
    otp_router,
    students_router,
    subjects_router,
    books_router,
    modules_router,
    parts_router,
    questions_router,
    question_options_router,
    mock_exams_router,
    mock_exam_question_router,
    module_content_router,
    study_materials_router,
    student_mock_exam_router,
    exam_attempt_router,
    exam_answer_router,
    practice_router,
    rentals_router,
    admin_rentals_router,
    news_router,
    orders_router,
    payments_router,
    entitlements_router,
    subscriptions_router,
    storage_router,
    admin_router,
    admin_access_router,
    student_notifications_router,
    mentorship_router,
    psychometric_admin_router,
    psychometric_student_router,
    psychometric_provider_router,
    subject_mock_exam_student_router,
    subject_mock_exam_admin_router,
    referrals_router,
    admin_referrals_router,
    analytics_router,
):
    app.include_router(router)


def _sqlstate(exc: SQLAlchemyError) -> str | None:
    """The PostgreSQL error code (e.g. 42P01) reported by pg8000, if any."""
    if not isinstance(exc, DBAPIError) or not exc.orig or not exc.orig.args:
        return None
    detail = exc.orig.args[0]
    code = detail.get("C") if isinstance(detail, dict) else None
    return code if isinstance(code, str) and re.fullmatch(r"[0-9A-Z]{5}", code) else None


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    if request.url.path.rstrip("/") not in {"/api/admin/signup", "/api/admin/signup/verify"}:
        return await request_validation_exception_handler(request, exc)
    # A model-level validation error can contain the entire submitted password form.
    detail = [{key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": detail})


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    # Log the error type and PostgreSQL error code only; SQL and parameters can contain personal data.
    code = _sqlstate(exc)
    logger.error(
        "Database error on %s %s: %s%s%s",
        request.method,
        request.url.path,
        type(exc).__name__,
        f" (SQLSTATE {code})" if code else "",
        f"; the database schema is not up to date: {_MIGRATE_HINT}" if code in _SCHEMA_ERRORS else "",
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "A database error occurred.", "request_id": request_id_var.get()},
    )


@app.get("/")
def home():
    return {"message": "Fly Stable Backend is running"}


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/health/database")
def database_health():
    try:
        test_database_connection()
    except SQLAlchemyError as error:
        logger.error("Database connection check failed: %s", type(error).__name__)
        raise HTTPException(
            status_code=503,
            detail="Database connection failed",
        ) from error

    return {"status": "healthy", "database": "connected"}
