"""Registration, OTP, login, tokens, password changes and role checks."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.timezone import IST
from app.models import OTPVerification, RefreshToken, StudentProfile, User
from tests.helpers import DEFAULT_PASSWORD, auth_headers

SIGNUP_URL = "/api/auth/signup"
LOGIN_URL = "/api/auth/login"


def signup_payload(**overrides):
    payload = {
        "name": "Riya Sharma",
        "email": "Riya.Sharma@Example.com",
        "phone": "9876543210",
        "password": "Pilot-Pass-123",
        "password_confirmation": "Pilot-Pass-123",
    }
    return payload | overrides


def login(client, username, password=DEFAULT_PASSWORD):
    return client.post(LOGIN_URL, data={"username": username, "password": password})


# ---------------------------------------------------------
# Registration
# ---------------------------------------------------------

def test_signup_creates_student_with_hashed_password_and_profile(
    client, db_session, otp_outbox
):
    response = client.post(SIGNUP_URL, json=signup_payload())

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "riya.sharma@example.com"  # stored in lower case
    assert body["role"] == "student"
    assert body["email_verified"] is False
    assert body["phone_verified"] is False
    assert body["student_profile"]["user_id"] == body["id"]

    user = db_session.scalar(select(User).where(User.email == body["email"]))
    assert user.password_hash != "Pilot-Pass-123"
    assert user.password_hash.startswith("$argon2")
    assert db_session.scalar(
        select(StudentProfile).where(StudentProfile.user_id == user.id)
    )

    # One registration code per channel, sent through the fake outbox.
    channels = sorted(item["channel"] for item in otp_outbox)
    assert channels == ["email", "phone"]

    # Only the hash of the code is stored.
    stored = db_session.scalars(
        select(OTPVerification).where(OTPVerification.user_id == user.id)
    ).all()
    codes = {item["code"] for item in otp_outbox}
    assert len(stored) == 2
    assert all(record.otp_hash not in codes for record in stored)


@pytest.mark.parametrize(
    "overrides",
    [
        {"password_confirmation": "Different-123"},
        {"password": "short", "password_confirmation": "short"},
        {"email": "not-an-email"},
        {"phone": "12ab"},
        {"name": "A"},
    ],
    ids=["passwords-differ", "short-password", "bad-email", "bad-phone", "short-name"],
)
def test_signup_rejects_invalid_input(client, overrides):
    response = client.post(SIGNUP_URL, json=signup_payload(**overrides))
    assert response.status_code == 422


@pytest.mark.parametrize("field", ["email", "phone"])
def test_signup_rejects_duplicate_email_or_phone(client, make_user, field):
    existing = make_user(email="taken@example.com", phone="9000000001")
    duplicate = {"email": existing.email, "phone": "9111111111"}
    if field == "phone":
        duplicate = {"email": "new@example.com", "phone": existing.phone}

    response = client.post(SIGNUP_URL, json=signup_payload(**duplicate))

    assert response.status_code == 409


# ---------------------------------------------------------
# OTP verification
# ---------------------------------------------------------

def _code_for(outbox, channel):
    return next(item["code"] for item in outbox if item["channel"] == channel)


def test_registration_otps_verify_account_and_allow_login(client, otp_outbox):
    payload = signup_payload()
    client.post(SIGNUP_URL, json=payload)
    email = payload["email"].lower()

    # Login is refused until both email and phone are verified.
    assert login(client, email, payload["password"]).status_code == 401

    email_check = client.post(
        "/api/otp/email/verify",
        json={"destination": email, "code": _code_for(otp_outbox, "email"),
              "purpose": "registration"},
    )
    phone_check = client.post(
        "/api/otp/phone/verify",
        json={"destination": payload["phone"], "code": _code_for(otp_outbox, "phone"),
              "purpose": "registration"},
    )

    assert email_check.status_code == 200 and email_check.json()["verified"] is True
    assert phone_check.status_code == 200
    assert login(client, email, payload["password"]).status_code == 200


def test_wrong_otp_is_rejected_and_counts_an_attempt(client, db_session, otp_outbox):
    payload = signup_payload()
    client.post(SIGNUP_URL, json=payload)
    real_code = _code_for(otp_outbox, "phone")
    wrong_code = "000000" if real_code != "000000" else "111111"

    response = client.post(
        "/api/otp/phone/verify",
        json={"destination": payload["phone"], "code": wrong_code,
              "purpose": "registration"},
    )

    assert response.status_code == 400
    record = db_session.scalar(
        select(OTPVerification).where(OTPVerification.phone == payload["phone"],
                                      OTPVerification.email.is_(None))
    )
    db_session.refresh(record)
    assert record.attempts == 1
    assert record.verified_at is None


def test_expired_otp_is_rejected(client, db_session, otp_outbox):
    payload = signup_payload()
    client.post(SIGNUP_URL, json=payload)
    for record in db_session.scalars(select(OTPVerification)).all():
        record.expires_at = datetime.now(IST) - timedelta(minutes=1)
    db_session.commit()

    response = client.post(
        "/api/otp/phone/verify",
        json={"destination": payload["phone"], "code": _code_for(otp_outbox, "phone"),
              "purpose": "registration"},
    )

    assert response.status_code == 400


# ---------------------------------------------------------
# Login
# ---------------------------------------------------------

def test_login_returns_tokens_accepted_by_me_endpoint(client, student_user):
    response = login(client, student_user.email)

    assert response.status_code == 200
    tokens = response.json()
    assert tokens["token_type"] == "bearer"
    assert tokens["access_token"] and tokens["refresh_token"]

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["id"] == str(student_user.id)
    assert "password_hash" not in me.json()


def test_login_works_with_phone_number(client, student_user):
    assert login(client, student_user.phone).status_code == 200


@pytest.mark.parametrize(
    "case", ["wrong-password", "unknown-user", "unverified", "inactive"]
)
def test_login_failures_return_the_same_401(client, make_user, case):
    user = make_user(
        verified=(case != "unverified"),
        status="inactive" if case == "inactive" else "active",
    )
    username = "nobody@example.com" if case == "unknown-user" else user.email
    password = "Wrong-Pass-999" if case == "wrong-password" else DEFAULT_PASSWORD

    response = login(client, username, password)

    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password."


def test_login_is_locked_after_five_failures(client, student_user):
    for _ in range(5):
        assert login(client, student_user.email, "Wrong-Pass-999").status_code == 401

    # Even the correct password is refused while the lock is active.
    locked = login(client, student_user.email)
    assert locked.status_code == 429
    assert int(locked.headers["Retry-After"]) > 0


# ---------------------------------------------------------
# Protected endpoints and roles
# ---------------------------------------------------------

def test_protected_endpoint_requires_a_token(client):
    assert client.get("/api/auth/me").status_code == 401


def test_invalid_token_is_rejected(client):
    response = client.get(
        "/api/auth/me", headers={"Authorization": "Bearer not.a.real.token"}
    )
    assert response.status_code == 401


def test_inactive_user_token_is_rejected(client, make_user):
    inactive = make_user(status="inactive")
    response = client.get("/api/auth/me", headers=auth_headers(inactive))
    assert response.status_code == 403


def test_student_cannot_use_admin_endpoint(client, student_headers):
    response = client.get("/api/admin/subjects", headers=student_headers)
    assert response.status_code == 403


def test_admin_cannot_use_student_only_endpoint(client, admin_headers):
    response = client.get("/api/student/exam-attempts/", headers=admin_headers)
    assert response.status_code == 403


# ---------------------------------------------------------
# Refresh tokens and logout
# ---------------------------------------------------------

def test_refresh_rotates_token_and_detects_reuse(client, db_session, student_user):
    first = login(client, student_user.email).json()["refresh_token"]

    rotated = client.post("/api/auth/refresh", json={"refresh_token": first})
    assert rotated.status_code == 200
    second = rotated.json()["refresh_token"]
    assert second != first

    # Reusing the old token fails AND revokes every session (theft protection).
    assert client.post("/api/auth/refresh", json={"refresh_token": first}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": second}).status_code == 401

    tokens = db_session.scalars(
        select(RefreshToken).where(RefreshToken.user_id == student_user.id)
    ).all()
    assert all(token.token_hash not in (first, second) for token in tokens)


def test_logout_revokes_the_refresh_token(client, student_user, student_headers):
    refresh_token = login(client, student_user.email).json()["refresh_token"]

    response = client.post(
        "/api/auth/logout", json={"refresh_token": refresh_token}, headers=student_headers
    )

    assert response.status_code == 200
    assert client.post(
        "/api/auth/refresh", json={"refresh_token": refresh_token}
    ).status_code == 401


# ---------------------------------------------------------
# Password change and reset
# ---------------------------------------------------------

def test_change_password_requires_the_current_password(client, student_user, student_headers):
    wrong = client.post(
        "/api/auth/change-password",
        json={"current_password": "Wrong-Pass-999", "new_password": "New-Pass-12345",
              "password_confirmation": "New-Pass-12345"},
        headers=student_headers,
    )
    assert wrong.status_code == 400

    ok = client.post(
        "/api/auth/change-password",
        json={"current_password": DEFAULT_PASSWORD, "new_password": "New-Pass-12345",
              "password_confirmation": "New-Pass-12345"},
        headers=student_headers,
    )
    assert ok.status_code == 200
    assert login(client, student_user.email, "New-Pass-12345").status_code == 200
    assert login(client, student_user.email, DEFAULT_PASSWORD).status_code == 401


def test_forgot_and_reset_password_with_email_code(client, student_user, otp_outbox):
    forgot = client.post(
        "/api/auth/forgot-password", json={"identifier": student_user.email}
    )
    assert forgot.status_code == 202
    code = _code_for(otp_outbox, "reset_email")

    reset = client.post(
        "/api/auth/reset-password",
        json={"identifier": student_user.email, "code": code,
              "new_password": "Reset-Pass-123", "password_confirmation": "Reset-Pass-123"},
    )

    assert reset.status_code == 200
    assert login(client, student_user.email, "Reset-Pass-123").status_code == 200


def test_forgot_password_does_not_reveal_unknown_accounts(client, otp_outbox):
    response = client.post(
        "/api/auth/forgot-password", json={"identifier": "ghost@example.com"}
    )
    assert response.status_code == 202
    assert otp_outbox == []
