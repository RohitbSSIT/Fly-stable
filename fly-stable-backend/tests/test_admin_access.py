import pytest
from sqlalchemy import select

from app.core.email import EmailDeliveryError
from app.core.jwt import create_access_token
from app.models.admin_access import Admin, SuperAdmin
from app.services import otp_service
from tests.helpers import DEFAULT_PASSWORD


ADMIN = "/api/admin"
STUDENT = "/api/auth"
APPLICANT = "applicant@example.com"
NEW_PASSWORD = "New-Command-Center-Password!"
BROWSER = {"X-Requested-With": "fly-stable"}


def login(client, prefix, email, password=DEFAULT_PASSWORD, **kwargs):
    return client.post(f"{prefix}/login", data={"username": email, "password": password}, **kwargs)


def bearer(response):
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def submit(client, email=APPLICANT):
    response = client.post(f"{ADMIN}/signup", json={"name": "  Flight Applicant  ", "email": email})
    assert response.status_code == 201, response.text
    result = response.json()
    assert result.pop("email_verification_required") is False
    return result


def decision(client, headers, request_id, result):
    return client.post(
        f"{ADMIN}/access-requests/{request_id}/review", headers=headers, json={"decision": result}
    )


def finish_setup(client, code, email=APPLICANT):
    return client.post(f"{ADMIN}/setup/verify", json={
        "email": email, "code": code, "new_password": NEW_PASSWORD, "password_confirmation": NEW_PASSWORD,
    })


def test_students_cannot_lock_an_admin_out_of_admin_login(client, admin_user):
    for _ in range(5):
        assert login(client, STUDENT, admin_user.email).status_code == 401
    assert login(client, STUDENT, admin_user.email).status_code == 429
    assert login(client, ADMIN, admin_user.email).status_code == 200


@pytest.mark.parametrize("review_result", ["Approved", "Rejected"])
def test_applicant_chooses_credentials_and_needs_verified_email_and_approval(
    client, db_session, admin_headers, otp_outbox, review_result,
):
    from app.models.admin_user import AdminUser

    payload = {
        "name": "New Administrator", "email": APPLICANT, "phone": "9876500123",
        "password": NEW_PASSWORD, "password_confirmation": NEW_PASSWORD,
    }
    invalid = client.post(f"{ADMIN}/signup", json={**payload, "password_confirmation": "DifferentPassword!"})
    assert invalid.status_code == 422
    assert NEW_PASSWORD not in invalid.text and "DifferentPassword!" not in invalid.text
    submit_response = client.post(f"{ADMIN}/signup", json=payload)
    assert submit_response.status_code == 201, submit_response.text
    submitted = submit_response.json()
    assert submitted["email_verification_required"] is True
    assert submitted["phone"] == payload["phone"]
    assert not {"password", "password_confirmation", "password_hash"} & submitted.keys()
    assert client.post(f"{ADMIN}/signup", json=payload).status_code == 409
    user = db_session.scalar(select(AdminUser).where(AdminUser.email == APPLICANT))
    initial_password_hash = user.password_hash
    assert initial_password_hash != NEW_PASSWORD
    assert user.phone is None

    notifications = client.get(f"{ADMIN}/notifications", headers=admin_headers)
    assert notifications.status_code == 200
    notification = notifications.json()[0]
    assert notification["request"]["id"] == submitted["id"]
    assert notification["request"]["email_verified_at"] is None
    assert client.get(f"{ADMIN}/notifications/unread-count", headers=admin_headers).json() == {"unread_count": 1}
    assert login(client, ADMIN, APPLICANT, NEW_PASSWORD).status_code == 401
    assert decision(client, admin_headers, submitted["id"], "Approved").status_code == 409

    code = otp_outbox[0]["code"]
    verify_url = f"{ADMIN}/signup/verify"
    assert client.post(verify_url, json={"email": APPLICANT, "code": code, "password": "wrong-password"}).status_code == 400
    assert client.post(verify_url, json={"email": APPLICANT, "code": code, "password": NEW_PASSWORD}).status_code == 200
    assert login(client, ADMIN, APPLICANT, NEW_PASSWORD).status_code == 401
    reviewed = decision(client, admin_headers, submitted["id"], review_result)
    assert reviewed.status_code == 200, reviewed.text
    assert reviewed.json()["email_verified_at"]
    assert user.password_hash == initial_password_hash
    assert len(otp_outbox) == 1
    assert login(client, STUDENT, APPLICANT, NEW_PASSWORD).status_code == 401
    sign_in = login(client, ADMIN, APPLICANT, NEW_PASSWORD)
    if review_result == "Approved":
        account = db_session.get(Admin, reviewed.json()["admin_account_id"])
        assert account.user_id == user.id
        assert account.is_active is True
        assert db_session.scalar(select(SuperAdmin).where(SuperAdmin.user_id == user.id)) is None
        assert client.get(f"{ADMIN}/me", headers=bearer(sign_in)).json()["role"] == "sub_admin"
    else:
        assert sign_in.status_code == 401
        assert reviewed.json()["admin_account_id"] is None


def test_signup_notifications_and_rejection(client, admin_headers, student_user, otp_outbox):
    assert client.post(f"{ADMIN}/signup", json={"name": "7", "email": "bad"}).status_code == 422
    assert client.post(f"{ADMIN}/signup", json={
        "name": "Flight Applicant", "email": APPLICANT, "role": "super_admin",
    }).status_code == 422
    request = submit(client, f"  {student_user.email.upper()}  ")
    request_id = request["id"]
    assert (request["email"], request["name"], request["status"]) == (
        student_user.email, "Flight Applicant", "Pending",
    )
    duplicate = client.post(f"{ADMIN}/signup", json={"name": "Flight Applicant", "email": student_user.email})
    assert duplicate.status_code == 409

    notifications = client.get(f"{ADMIN}/notifications", headers=admin_headers).json()
    assert len(notifications) == 1 and notifications[0]["request_id"] == request_id
    unread_url = f"{ADMIN}/notifications/unread-count"
    assert client.get(unread_url, headers=admin_headers).json() == {"unread_count": 1}
    assert client.get(f"{ADMIN}/access-requests", headers=admin_headers).json() == [request]
    assert client.get(f"{ADMIN}/access-requests/{request_id}", headers=admin_headers).json() == request

    read_url = f"{ADMIN}/notifications/{notifications[0]['id']}/read"
    marked = client.patch(read_url, headers=admin_headers).json()
    assert marked["read_at"] is not None
    assert client.patch(read_url, headers=admin_headers).json() == marked
    assert client.get(unread_url, headers=admin_headers).json() == {"unread_count": 0}

    student_headers = bearer(login(client, STUDENT, student_user.email))
    for request_status in ("Pending", "Rejected"):
        assert login(client, ADMIN, student_user.email).status_code == 401
        assert client.get(f"{ADMIN}/overview", headers=student_headers).status_code == 403
        assert client.post(f"{ADMIN}/setup/request", json={"email": student_user.email}).status_code == 202
        assert not otp_outbox
        assert finish_setup(client, "123456", student_user.email).status_code == 400
        if request_status == "Pending":
            rejected = decision(client, admin_headers, request_id, "Rejected")
            assert rejected.status_code == 200, rejected.text
            assert rejected.json()["status"] == "Rejected"
            assert rejected.json()["reviewer_id"] and rejected.json()["reviewed_at"]
            assert rejected.json()["admin_account_id"] is None
    assert login(client, STUDENT, student_user.email).status_code == 200
    assert decision(client, admin_headers, request_id, "Rejected").json() == rejected.json()
    assert decision(client, admin_headers, request_id, "Approved").status_code == 409
    assert client.get(f"{ADMIN}/access-requests/history", headers=admin_headers).json() == [rejected.json()]
    assert client.get(f"{ADMIN}/access-requests", headers=admin_headers).json() == []
    assert submit(client, student_user.email)["id"] != request_id


def test_approved_applicant_can_retry_delivery_and_sign_in(client, admin_headers, otp_outbox, monkeypatch):
    request_id = submit(client)["id"]
    with monkeypatch.context() as delivery:
        def fail_email(*_):
            raise EmailDeliveryError("test delivery failure")

        delivery.setattr(otp_service, "_deliver", fail_email)
        approved = decision(client, admin_headers, request_id, "Approved")
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "Approved"
    assert approved.json()["admin_account_id"]
    assert decision(client, admin_headers, request_id, "Approved").json() == approved.json()
    assert decision(client, admin_headers, request_id, "Rejected").status_code == 409
    assert not otp_outbox
    assert client.post(f"{ADMIN}/signup", json={"name": "Flight Applicant", "email": APPLICANT}).status_code == 409
    assert login(client, ADMIN, APPLICANT, NEW_PASSWORD).status_code == 401

    sent = client.post(f"{ADMIN}/setup/request", json={"email": APPLICANT.upper()})
    assert sent.status_code == 202 and len(otp_outbox) == 1
    code = otp_outbox[0]["code"]
    assert finish_setup(client, code).status_code == 200
    assert finish_setup(client, code).status_code == 400
    sub_login = login(client, ADMIN, APPLICANT, NEW_PASSWORD)
    sub_headers = bearer(sub_login)
    me = client.get(f"{ADMIN}/me", headers=sub_headers).json()
    assert me["id"] == approved.json()["admin_account_id"]
    assert me["role"] == "sub_admin"
    assert client.get(f"{ADMIN}/overview", headers=sub_headers).status_code == 200
    assert login(client, STUDENT, APPLICANT, NEW_PASSWORD).status_code == 401

    notification = client.get(f"{ADMIN}/notifications", headers=admin_headers).json()[0]
    for path in (
        "access-requests", "access-requests/history", f"access-requests/{request_id}",
    ):
        assert client.get(f"{ADMIN}/{path}", headers=sub_headers).status_code == 403
    assert decision(client, sub_headers, request_id, "Approved").status_code == 403
    assert client.get(f"{ADMIN}/notifications", headers=sub_headers).json() == []
    assert client.get(f"{ADMIN}/notifications/unread-count", headers=sub_headers).json() == {"unread_count": 0}
    assert client.patch(f"{ADMIN}/notifications/{notification['id']}/read", headers=sub_headers).status_code == 404


def test_admin_and_student_accounts_are_separate(
    client, db_session, admin_user, otp_outbox, monkeypatch,
):
    from app.models.user import User

    # The administrator lives only in admin_users: there is no student account behind it.
    assert db_session.scalar(select(User).where(User.email == admin_user.email)) is None
    admin_login = login(client, ADMIN, admin_user.email, headers=BROWSER)
    headers = bearer(admin_login)
    assert "fs_admin_refresh=" in admin_login.headers["set-cookie"]
    assert admin_login.json()["refresh_token"] is None
    assert client.get(f"{ADMIN}/me", headers=headers).json()["role"] == "super_admin"

    # Admin credentials, tokens and sessions never work on the student side.
    wrong_login = login(client, STUDENT, admin_user.email, headers=BROWSER)
    assert wrong_login.status_code == 401 and "set-cookie" not in wrong_login.headers
    assert client.get(f"{STUDENT}/me", headers=headers).status_code == 403
    assert client.get("/api/student/exam-attempts/", headers=headers).status_code == 403
    student_scoped = create_access_token(str(admin_user.id))
    assert client.get(f"{ADMIN}/overview", headers={"Authorization": f"Bearer {student_scoped}"}).status_code == 403
    assert client.get(f"{STUDENT}/me", headers={"Authorization": f"Bearer {student_scoped}"}).status_code == 401
    assert client.post(f"{STUDENT}/refresh", headers=BROWSER).status_code == 401
    assert client.post(f"{ADMIN}/refresh").status_code == 403
    assert client.post(f"{ADMIN}/refresh", headers=BROWSER).status_code == 200

    # Student sign-in codes are never sent for an administrator's email.
    otp_outbox.clear()
    response = client.post("/api/otp/email/request", json={"destination": admin_user.email, "purpose": "login"})
    assert response.status_code in (200, 202) and not otp_outbox

    admin_refresh = login(client, ADMIN, admin_user.email).json()["refresh_token"]
    assert client.post(f"{STUDENT}/refresh", json={"refresh_token": admin_refresh}).status_code == 401
    account = db_session.scalar(select(SuperAdmin).where(SuperAdmin.user_id == admin_user.id))
    account.is_active = False
    db_session.commit()
    assert client.get(f"{ADMIN}/overview", headers=headers).status_code == 403
    assert client.post(f"{ADMIN}/refresh", json={"refresh_token": admin_refresh}).status_code == 401


def test_one_email_can_hold_separate_student_and_admin_accounts(
    client, db_session, admin_headers, student_user, otp_outbox,
):
    from app.models.admin_user import AdminUser

    student_refresh = login(client, STUDENT, student_user.email).json()["refresh_token"]
    request = submit(client, student_user.email)
    approved = decision(client, admin_headers, request["id"], "Approved")
    assert approved.status_code == 200, approved.text
    # Approval creates a new administrator account; the student account is untouched.
    admin = db_session.scalar(select(AdminUser).where(AdminUser.email == student_user.email))
    assert admin is not None and admin.id != student_user.id
    db_session.refresh(student_user)
    assert (student_user.role, student_user.status) == ("student", "active")
    assert client.post(f"{STUDENT}/refresh", json={"refresh_token": student_refresh}).status_code == 200

    # The student password does not unlock the admin account; it gets its own password by email code.
    assert login(client, ADMIN, student_user.email).status_code == 401
    assert finish_setup(client, otp_outbox[-1]["code"], student_user.email).status_code == 200
    assert login(client, ADMIN, student_user.email).status_code == 401
    admin_headers_for_user = bearer(login(client, ADMIN, student_user.email, NEW_PASSWORD))
    assert client.get(f"{ADMIN}/me", headers=admin_headers_for_user).json()["role"] == "sub_admin"
    # ...and the admin password does not unlock the student account.
    assert login(client, STUDENT, student_user.email, NEW_PASSWORD).status_code == 401
    assert login(client, STUDENT, student_user.email).status_code == 200
