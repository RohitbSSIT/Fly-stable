# Fly Stable Backend

FastAPI + PostgreSQL (AWS RDS) backend for the Fly Stable learning platform:
authentication, student profiles, subjects → books → modules, module content and
study materials, MCQ practice and study progress, timed mock exams, psychometric
assessments, subscriptions,
rentals with KYC, mentorship, news, orders, payments (Razorpay) and entitlements.

## 1. Setup (Windows PowerShell)

Python 3.10 or newer (3.12 recommended; CI uses 3.12) and PostgreSQL 14+. Run everything from the
project root (the folder containing `app/`).

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt   # app + test dependencies
Copy-Item .\.env.example .\.env      # then set the database: DB_* values or DATABASE_URL
# local PostgreSQL only: create the database once, e.g. in psql:  CREATE DATABASE flystable;
python -m alembic upgrade head       # create/upgrade tables (safe to re-run; needed before the first login)
python -m app.seed_demo              # development only: demo accounts, curriculum, exams, plans, mentorship purposes
python -m unittest discover -s tests -v   # unit tests; see section 6 for database tests
python -m uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/docs (turned off when `APP_ENV=production`). The web app
(`fly-stable-frontend`, branch `integration/full-website-backend-api`) runs on http://localhost:3000 and
proxies `/api` here.

**Hosted PostgreSQL (Neon and similar).** Paste the provider's connection string into `.env` as
`DATABASE_URL=postgresql://<user>:<password>@<host>/<database>?sslmode=require` (`DB_URL` is read too); it
takes precedence over the `DB_*` values, and its `sslmode` is applied. Run `python -m alembic upgrade head`
against it before the first login: an empty database answers every API call with `500` and the log says
`the database schema is not up to date`. Leave `DB_SSL_CA_CERT` empty unless you have a CA bundle file.

**Secrets in development.** If `JWT_SECRET_KEY` / `OTP_HASH_SECRET` are empty, the app generates them once
and keeps them in `.local_storage/dev-secrets.json` (gitignored), so sign-ins survive restarts. Production
(`APP_ENV=production`) refuses to start without real values.

**Startup checks.** At startup the API logs a warning when the database is unreachable or its migrations
are behind the code, and a database error log line carries the PostgreSQL error code.

`python -m app.seed_demo` refuses to run unless `APP_ENV=development`. It creates the demo accounts
`admin.demo@example.com` / `FlyAdmin@123` and `student.demo@example.com` / `FlyStudent@123`, the Study Hub
curriculum and question bank, one mock exam per subject (plus the subject-wise mock exam settings), two plans, three mentorship purposes and the
CX-3 rental product. Re-running it changes nothing. `GET /health/database` returns
`{"status": "healthy", "database": "connected"}` when the database is reachable.

The copied `.env.example` is ready for local use: local PostgreSQL without SSL, OTPs and emails printed in
the terminal, KYC files in `.local_storage/`, and payments answering "Razorpay credentials are not configured"
until test keys are added. For production set `APP_ENV=production`, the RDS host with `DB_SSLMODE=require`,
`OTP_DELIVERY_MODE=sms` with the SMTP and Twilio values, the Razorpay keys, an S3 bucket and `ALLOWED_HOSTS`.

### Configuration (`.env`)

All settings are defined once in `app/core/config.py` and read from the project-root
`.env` (shell variables override it). The app refuses to start if a required value
is missing or invalid.

| Variable | Notes |
|---|---|
| `DATABASE_URL` (or `DB_URL`) | Optional single connection string (`postgresql://user:password@host:5432/dbname?sslmode=require`), e.g. from Neon; overrides the `DB_*` values below |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL connection (required unless `DATABASE_URL` is set): local, or AWS RDS in production. Uses the pure-Python `pg8000` driver (no native PostgreSQL library needed); times are shown in India time (Asia/Kolkata) |
| `DB_SSLMODE` | `require` for RDS / Neon (default, encrypted); `verify-full` also verifies the certificate and host name (system CA store); `disable` only for a local PostgreSQL without SSL |
| `DB_SSL_CA_CERT` | Optional path (absolute or relative to the project root) to a CA bundle such as the AWS RDS `global-bundle.pem` to verify the server certificate; the app refuses to start if the file does not exist |
| `JWT_SECRET_KEY`, `OTP_HASH_SECRET` | At least 32 random characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Required in production; generated into `.local_storage/dev-secrets.json` in development when empty |
| `APP_ENV` | `development` or `production` |
| `OTP_DELIVERY_MODE` | `console` prints email and phone OTPs in the backend terminal (development only); `sms` sends them by email (SMTP) and SMS (Twilio) |
| `SMTP_*` | Gmail SMTP for email OTPs and notifications (use a Google App Password). Payment receipts, refunds, rental status changes and confirmed sessions are emailed after the change is saved, on a background thread; without SMTP in development they are printed in the terminal |
| `TWILIO_*` | Twilio for phone OTPs when `OTP_DELIVERY_MODE=sms` |
| `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID` | Optional Google / Apple sign-in: the OAuth web client ID and the Apple Services ID ID tokens must be issued to. Empty turns the provider off |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay checkout |
| `RAZORPAY_WEBHOOK_SECRET` | Secret of the Razorpay webhook pointing to `POST /api/payments/webhook` (events `payment.captured`, `order.paid`, `payment.failed`) |
| `AWS_REGION`, `AWS_S3_BUCKET` | Private S3 bucket for rental KYC documents (block all public access). In development without a bucket, files go to `.local_storage/` and are served through signed, expiring links |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Optional; leave empty to use the server's IAM role. Needs `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on the bucket |
| `S3_PRESIGNED_URL_EXPIRE_SECONDS`, `KYC_MAX_UPLOAD_MB` | Download link lifetime (default 300 s) and upload size limit (default 5 MB) |
| `CORS_ORIGINS` | Comma-separated frontend origins (explicit; `*` is refused because sessions use cookies) |
| `REFRESH_COOKIE_SAMESITE` | `lax` (default) when the site and API share a domain; `none` only for unrelated domains (production) |
| `LOG_LEVEL`, `LOG_FORMAT` | Log level (default `INFO`) and `text` or `json` lines (default: `json` in production). Each request gets an ID (kept from a valid incoming `X-Request-ID`, else generated) that appears in every log line, the `X-Request-ID` response header and 500 error bodies; the access log records method, path (no query string), status and duration only |
| `ALLOWED_HOSTS` | Comma-separated host names the API answers to in production (default `*`) |

Never commit `.env`; `.env.example` holds placeholders only.

### Psychometric assessments

New assessments use `physics`, `mathematics`, or `personality` as their `assessment_type`.
Clients can send uppercase values and responses use lowercase.

| Audience | Paths |
| --- | --- |
| Admin | `GET/POST /api/admin/psychometric/assessments`, `GET/PATCH/PUT/DELETE /api/admin/psychometric/assessments/{assessment_id}`, and question CRUD under `/{assessment_id}/questions` |
| Student | `GET /api/psychometric/assessment-types`, `GET /api/psychometric/assessments` and `/{assessment_id}`, `POST /api/psychometric/start`, `GET /api/psychometric/attempts/{id}`, `PUT /api/psychometric/attempts/{id}/answers`, `POST /api/psychometric/attempts/{id}/submit`, `GET /api/psychometric/results/{id}` and `GET /api/psychometric/history` |
| Admin Student Details | `GET /api/admin/students/{student_id}` includes `physics_assessment_history`, `mathematics_assessment_history`, and `personality_assessment_history`. The existing `/psychometric-tests` section supports `?assessment_type=`. |

Admin and student assessment lists and student history accept `?assessment_type=`. The student
result endpoint can use the same filter to require a matching type. The attempt response includes
questions and the student's saved selections. Student question responses omit answer keys and
Personality scoring rules.

Create an assessment with `title`, `assessment_type`, and `duration_minutes`. Add questions, then
publish it with `is_published: true` or deactivate it with `is_published: false`. Set `total_questions`
to select that many questions in `question_order` or leave it null to use every question.
Each Physics and Mathematics question has distinct options, one correct option, and `marks` (default 1).
The existing `question_text`, `option_text`, and `is_correct` inputs are accepted for academic questions.
The server counts correct, incorrect, and unanswered questions separately and calculates the
mark-weighted percentage. A repeated submission returns the stored result.

For local Personality scoring, create questions with option keys, then PATCH `scoring_rules` on
the assessment. Replace the placeholders with the approved dimension names, option points, and weights.

```json
{
  "scoring_rules": {
    "option_scores": {
      "<question-uuid>": {
        "A": {"<dimension>": "2"},
        "B": {"<dimension>": "-1"}
      }
    },
    "overall_weights": {"<dimension>": "1"}
  },
  "is_published": true
}
```

Include each question and option from the bank in `option_scores`. An omitted dimension in an
option map, or an unanswered question, contributes zero points. The server adds the selected
option points by dimension and sums the dimension totals multiplied by their configured weights.
Results expose `personality_results` and `overall_result`. Set up a new assessment when changing
the scoring rules or question text for a version students have already attempted.

Provider-backed Personality assessments use `provider_key` and remain pending until the provider
posts a signed callback to `POST /api/psychometric/webhook`.
The callback signature is the hex HMAC-SHA256 of the exact request body, sent in
`X-Psychometric-Signature` (optionally prefixed by `sha256=`). Configure a strong
`PSYCHOMETRIC_WEBHOOK_SECRET` before enabling provider callbacks.

Migration `b73e94ba2901` retains historical combined `physics_math` entries in the unfiltered
history and stops new combined attempts. It unpublishes legacy local Personality assessments
until they are configured and republished. Previously stored results stay attached to their original attempts.

## 2. Authentication flow

1. `POST /api/auth/signup` creates a student (and an empty student profile) and sends
   registration OTPs to the email and the phone.
2. Verify both with `POST /api/otp/email/verify` and `POST /api/otp/phone/verify`
   (`purpose: "registration"`). Codes can be re-sent with `/api/otp/{email|phone}/request`.
3. `POST /api/auth/login` (form fields `username` = email or phone, `password`) returns
   a student access token and refresh token. The Command Center uses its own sign-in endpoint.
4. `POST /api/auth/refresh` rotates the refresh token; re-using an old one revokes all sessions.
   Browser clients send `X-Requested-With: fly-stable` on every request: the refresh token is then
   set as an httpOnly cookie (`fs_refresh`, path `/api/auth`, `Secure` in production, SameSite from
   `REFRESH_COOKIE_SAMESITE`) instead of being returned in the body, and `refresh`/`logout` read it
   from the cookie. The header is the CSRF guard: other sites cannot send it past CORS. Clients
   without the header (API tools) keep receiving and sending `refresh_token` in JSON.
5. Passwordless login: request an OTP with `purpose: "login"` and verify it.
6. Google / Apple: `POST /api/auth/oauth/{google|apple}` with the provider's ID token (and the
   nonce the page used). The token's signature (provider JWKS), audience (`GOOGLE_CLIENT_ID` /
   `APPLE_CLIENT_ID`), issuer and expiry are checked. A linked identity, or an existing account with
   the same provider-verified email, signs in. A new user gets `phone_required` and a 15-minute
   `signup_token`: `POST /api/auth/oauth/complete` with a name and phone creates the student and sends
   a phone OTP; after `/api/otp/phone/verify` the same sign-in call returns tokens.
7. `forgot-password` / `reset-password` use an OTP sent to the email or phone;
   `change-password` needs the current password. Both sign out every session.

Rules: OTPs are 6 digits, expire after `OTP_EXPIRE_MINUTES`, allow `OTP_MAX_ATTEMPTS`
wrong tries, have a resend cooldown and an hourly limit, and are stored only as hashes.
Five failed logins lock that identifier/IP for 15 minutes. Passwords use Argon2.

Rate limits (`app/services/rate_limit.py`) are counted in PostgreSQL, so they hold across API
instances, and answer `429` with `Retry-After`: sign-up, OTP, password reset and token refresh per
IP address; practice answers and KYC uploads per student. The Razorpay webhook is not limited (it
is authenticated by its HMAC signature and is idempotent). Behind a load balancer, start uvicorn
with `--proxy-headers --forwarded-allow-ips=<proxy address>` so limits see the real client IP.

Apply `python -m alembic upgrade head` before releasing the admin sign-in flow. It moves existing
administrators out of `users` into `admin_users`, keeping their ids, emails, password hashes,
sessions and content attribution, so they keep signing in with the same password. When a former
combined account owns student records, the migration moves those records together to a separate
student account with the same verified email and phone. Use the student password reset to sign in
to that account. Missing verification or an existing student with a matching email stops the
migration so ownership can be confirmed.
Student sessions continue to work. To bootstrap a Super Admin on a fresh database, create one and
then set its password with **Set up or reset password** on `/admin/login` (a code is emailed):

```powershell
python -m app.promote_admin admin@example.com --name "Owner Name"
```

### Command Center API for fly-stable-frontend

Administrator accounts are kept apart from student accounts. `admin_users` holds each
administrator's name, normalized email, password hash and verification state; administrator
sessions are in `admin_refresh_tokens` and their email codes are `otp_verifications` rows with
`admin_user_id`. Super Admin privileges and notification ownership reference `super_admins`;
approved applications reference `admins`, whose accounts appear as Sub Admins in the API. Both
role tables link to `admin_users`. `users` holds student accounts only: `/api/auth/*` (student
login, sign-up, OTP, Google/Apple) never accepts an administrator, and `/api/admin/login` never
accepts a student. The same email may have a student account and a separate administrator account;
their passwords never unlock each other. Content `created_by`/`updated_by` columns reference
`admin_users`; a rental status change records `changed_by` (student) or `changed_by_admin_id`.

The frontend pages `/admin/login` and `/admin/signup` submit to `/api/admin/login` and
`/api/admin/signup`. Send the Command Center access token as `Authorization: Bearer <access_token>`
on protected requests. Both admin roles can use the existing Command Center APIs. The access
review and notification endpoints require the `super_admin` role. Admin authorization is checked
against the current account on every request.

| Method and path | Request | Result and authorization |
| --- | --- | --- |
| `POST /api/admin/login` | Form-encoded `username` (email or existing phone) and `password` | Public. 200 with admin tokens for an active Super Admin or an approved Sub Admin who has completed email setup. Invalid credentials or account eligibility return the same 401. |
| `POST /api/admin/refresh` | Admin cookie or JSON `{refresh_token}` | 200 with rotated admin tokens. Invalid, expired, revoked or student refresh tokens return 401. |
| `GET /api/admin/me` | Admin bearer | 200 with `id` (admin account UUID), `user_id` (authentication UUID), `name`, `email`, and `role` (`super_admin` or `sub_admin`). |
| `POST /api/admin/logout` | Admin bearer and admin cookie or JSON `{refresh_token}` | 200 with `message`. Revokes the current admin refresh token and clears the admin cookie. |
| `POST /api/admin/logout-all` | Admin bearer | 200 with `message`. Revokes all admin refresh tokens for the caller and clears the admin cookie. |
| `POST /api/admin/signup` | JSON `{name, email, phone, password, password_confirmation}` | Public. 201 with a Pending request and `email_verification_required: true`. Sends a verification code and creates a Super Admin notification. Duplicate pending requests or an existing authentication email return 409. |
| `POST /api/admin/signup/resend` | JSON `{email}` | Public. 202 with a generic `message`. Resends the code for an eligible pending application. |
| `POST /api/admin/signup/verify` | JSON `{email, password, code}` | Public. 200 with `message` after verifying email. Invalid credentials or code return 400. Approval is still required for sign-in. |
| `POST /api/admin/setup/request` | JSON `{email}` | Public. 202 with a generic `message`. Requests or resends the email code for an approved applicant or an active admin recovering their password. |
| `POST /api/admin/setup/verify` | JSON `{email, code, new_password, password_confirmation}` | Public. 200 with `message` after setting the password and verifying email ownership. The code is six ASCII digits and the password is 8–128 characters. Invalid, expired, or used codes return 400. Submit the new credentials to `/api/admin/login` to get tokens. |
| `GET /api/admin/access-requests` | Optional `limit` and `offset` | Super Admin. 200 with an array of Pending requests, newest first. |
| `GET /api/admin/access-requests/history` | Optional `limit` and `offset` | Super Admin. 200 with an array of Approved and Rejected requests, most recently reviewed first. |
| `GET /api/admin/access-requests/{request_id}` | Request UUID | Super Admin. 200 with the matching request, including a reviewed request. |
| `POST /api/admin/access-requests/{request_id}/review` | JSON `{decision}`, either `"Approved"` or `"Rejected"` | Super Admin. 200 with the reviewed request. Repeating the same decision returns the original result. An unverified new application, conflicting decision, or unavailable authentication identity returns 409. |
| `GET /api/admin/notifications` | Optional `limit`, `offset`, `is_read`, and `event_type` | 200 with an array of the caller's notifications, newest first. |
| `GET /api/admin/notifications/unread-count` | Admin bearer | 200 with `{unread_count}`. |
| `GET /api/admin/notifications/{notification_id}` | Notification UUID | 200 with the caller's notification, including `request` when applicable. |
| `PATCH /api/admin/notifications/{notification_id}/read` | Notification UUID | 200 with the updated notification. Repeated calls preserve its first read timestamp. |
| `PATCH /api/admin/notifications/read-all` | Admin bearer | 200 with `{marked_read}` for the caller's inbox. |

Signup trims the name and requires 2–100 characters and at least one letter. The email must be
valid and is stored in lowercase. The mobile number is contact information. Passwords use the
authentication provider's existing 8–128 character policy and hashing. Access request responses
contain `id`, `name`, normalized `email`, `phone`, `email_verified_at`, `status` (`Pending`, `Approved`,
or `Rejected`), `submitted_at`, `reviewer_id` (Super Admin account UUID), `reviewed_at`, and
`admin_account_id`. Review fields are null until review. `admin_account_id` is populated on approval.
Access-request notifications include `request_id` and the existing timestamps. Open
`/api/admin/access-requests/{request_id}` using the notification's `request_id`. Timestamps are
ISO 8601 and IDs are UUID strings.

New applicants verify their email using the code and password from their application. Approval then
activates the Sub Admin account in the same transaction as the decision, and the applicant can use
their chosen password to sign in. Requests submitted with the legacy `{name, email}` contract still
use email and password setup after approval via `setup/request` and `setup/verify`. Pending and
rejected requests grant no Command Center access.

Login and refresh return `access_token`, `token_type: "bearer"`, `expires_in` in seconds, and
`refresh_token`. Browser requests send `X-Requested-With: fly-stable` and include cookies. The
refresh token is then delivered via the httpOnly `fs_admin_refresh` cookie (path `/api/admin`,
`Secure` in production, configured SameSite) and its JSON field is null. Keep the student and admin
access tokens in distinct frontend session state, and refresh them through their respective
endpoints. Admin credentials cannot obtain sessions via student password, OTP, Google, Apple, or
refresh endpoints. Student and admin sign-in rate limits are counted independently. Logout revokes
refresh tokens. Already issued access tokens expire after
`ACCESS_TOKEN_EXPIRE_MINUTES` and still require an active account.

API errors include `detail`. Protected endpoints return 401 for a missing or invalid bearer and
403 for insufficient access. A cookie request without the CSRF header returns 403. Unknown request
IDs and missing or unowned notifications return 404. Validation errors return 422 and use
FastAPI's field-error array in `detail`. Rate-limited endpoints return 429 and `Retry-After`.

#### Admin Portal inbox integration

Use `Authorization: Bearer <admin access token>` from `POST /api/admin/login` on every inbox call.
Active, verified Super Admins and Sub Admins receive business events. Access-request notifications
go to Super Admins. Each recipient has their own notification ID, unread count, and read timestamp.
Student tokens receive 403. An unknown ID or another admin's notification ID returns 404.

`GET /api/admin/notifications?limit=50&offset=0&is_read=false&event_type=RENTAL_RETURNED`
returns an array. The default limit is 50, the maximum is 200, and the default offset is 0.
Omit either filter to include all states or event types. Results sort newest first.
The single-notification GET returns one object with the same fields.

```json
[
  {
    "id": "da3029da-88d1-42d1-86b2-b45ca4d75e42",
    "request_id": null,
    "event_type": "RENTAL_RETURNED",
    "title": "Rental returned",
    "message": "The rental equipment has been marked as returned.",
    "entity_type": "rental_order",
    "entity_id": "b70be757-91e6-4c22-a854-6d87b6309ac4",
    "student_id": "362a362a-3737-4c77-aabb-0211f46378cb",
    "metadata": {
      "student_id": "362a362a-3737-4c77-aabb-0211f46378cb",
      "student_name": "Example Student",
      "student_email": "student@example.com",
      "rental_order_id": "b70be757-91e6-4c22-a854-6d87b6309ac4",
      "order_number": "RENT-EXAMPLE",
      "products": [{"product_id": "2efef252-9e38-483f-9d3d-f34109040f74", "product_name": "ASA CX-3 Flight Computer"}],
      "duration_days": 3,
      "start_date": "2026-11-20",
      "end_date": "2026-11-22",
      "amount": "300.00",
      "payment_status": "not_required",
      "rental_status": "returned"
    },
    "created_at": "2026-11-22T11:00:00+05:30",
    "read_at": null,
    "is_read": false,
    "request": null
  }
]
```

`GET /api/admin/notifications/unread-count` returns `{"unread_count": 1}`. The count covers the
entire inbox. `PATCH /api/admin/notifications/read-all` returns `{"marked_read": 1}` with the
number of newly read rows.

`PATCH /api/admin/notifications/{notification_id}/read` returns the notification fields with
the first read timestamp. The nested `request` is available on GET.

```json
{
  "id": "da3029da-88d1-42d1-86b2-b45ca4d75e42",
  "request_id": null,
  "event_type": "RENTAL_RETURNED",
  "title": "Rental returned",
  "message": "The rental equipment has been marked as returned.",
  "entity_type": "rental_order",
  "entity_id": "b70be757-91e6-4c22-a854-6d87b6309ac4",
  "student_id": "362a362a-3737-4c77-aabb-0211f46378cb",
  "metadata": {
    "student_id": "362a362a-3737-4c77-aabb-0211f46378cb",
    "student_name": "Example Student",
    "student_email": "student@example.com",
    "rental_order_id": "b70be757-91e6-4c22-a854-6d87b6309ac4",
    "order_number": "RENT-EXAMPLE",
    "products": [{"product_id": "2efef252-9e38-483f-9d3d-f34109040f74", "product_name": "ASA CX-3 Flight Computer"}],
    "duration_days": 3,
    "start_date": "2026-11-20",
    "end_date": "2026-11-22",
    "amount": "300.00",
    "payment_status": "not_required",
    "rental_status": "returned"
  },
  "created_at": "2026-11-22T11:00:00+05:30",
  "read_at": "2026-11-22T11:03:00+05:30",
  "is_read": true
}
```

| Event | Business trigger and navigation identifier |
| --- | --- |
| `ADMIN_ACCESS_REQUEST_CREATED` | Access request submitted. Use `entity_id` or `request_id` with `GET /api/admin/access-requests/{request_id}`. |
| `SUBSCRIPTION_CREATED` | Verified captured payment activates a paid subscription. Use `entity_id` or `metadata.subscription_id` to identify the record within `GET /api/admin/subscriptions`. Metadata also includes `plan_name`, `amount`, `payment_id`, `payment_status`, `subscription_status`, `starts_at`, and `ends_at`. |
| `RENTAL_REQUEST_CREATED` | Historical event for a rental created before direct booking. |
| `RENTAL_CONFIRMED` | The backend confirms a direct booking, or verifies capture for an existing gateway checkout. CX-3 bookings get a product-specific title. |
| `RENTAL_CANCELLED` | Historical event from the former cancellation workflow. |
| `RENTAL_RETURNED` | A shipped rental is marked returned and its stock is released. |

For rental events, use `entity_id` or `metadata.rental_order_id` with
`GET /api/admin/rentals/orders/{order_id}`. Amounts are INR decimal strings. Business notifications
store the student's name and email, with no phone or shipping address in the inbox payload.

The real-time integration uses HTTP polling. Fetch the first page and unread count when the portal
opens and when it reconnects or regains focus. Refresh periodically while visible and after read
actions, and merge rows by notification ID. Use the existing admin refresh flow on token expiry.
This release has no WebSocket URL or wire messages.

#### Student inbox and two-way notifications

The student inbox uses the access token from `POST /api/auth/login`. The admin inbox uses the
token from `POST /api/admin/login`. Each request uses `Authorization: Bearer <access token>`.
The server resolves the recipient from the token. Admin copies are independent and go to active,
email-verified Super Admins and approved, active Sub Admins. Admin access requests go to Super Admins.

Under both `/api/student/notifications` and `/api/admin/notifications`, use these methods:

| Method and suffix | Response |
| --- | --- |
| `GET` | Array of notifications, newest first. Accepts `limit` (1–200, default 50), `offset` (default 0), `is_read`, and `event_type`. |
| `GET /unread-count` | `{"unread_count": 1}` across the caller's inbox. |
| `GET /{notification_id}` | One notification. |
| `PATCH /{notification_id}/read` | The updated notification. Repeating the call preserves its first `read_at`. |
| `PATCH /read-all` | `{"marked_read": 1}` with the number of newly read notifications. |

For example, call `GET /api/student/notifications?is_read=false&event_type=MENTORSHIP_CONFIRMED&limit=20`.
Its response is an array like the following. Detail and mark-read return one object. Admin
responses also retain `request_id` and include the nested `request` on GET for access requests.

```json
[
  {
    "id": "254f3184-0cd5-48aa-b25b-803483783520",
    "event_type": "MENTORSHIP_CONFIRMED",
    "title": "Mentorship confirmed",
    "message": "Your mentorship session has been confirmed.",
    "entity_type": "mentorship_booking",
    "entity_id": "2572aa17-1609-4f48-a5d1-72ae8e11ae05",
    "student_id": "362a362a-3737-4c77-aabb-0211f46378cb",
    "metadata": {
      "booking_id": "2572aa17-1609-4f48-a5d1-72ae8e11ae05",
      "purpose_id": "863e71d1-9f17-46ea-b590-9ea1781dc776",
      "purpose_name": "Career guidance",
      "session_type": "Career guidance",
      "mentor_id": null,
      "mentor_name": null,
      "session_date": "2026-11-23",
      "start_time": "11:00:00",
      "end_time": "12:00:00",
      "duration_minutes": 60,
      "booking_status": "confirmed",
      "previous_status": "pending"
    },
    "created_at": "2026-11-20T15:00:00+05:30",
    "read_at": null,
    "is_read": false
  }
]
```

| Business action | Recipient and event |
| --- | --- |
| Student books mentorship | Admin `MENTORSHIP_BOOKED`. Use `entity_id` at `GET /api/admin/mentorship/bookings/{booking_id}`. The current purpose-based workflow leaves mentor fields null. |
| Admin changes mentorship status or schedule | Student `MENTORSHIP_CONFIRMED`, `MENTORSHIP_REJECTED` (booking status `unavailable`), `MENTORSHIP_CANCELLED`, `MENTORSHIP_COMPLETED`, or `MENTORSHIP_UPDATED`. Find the booking in `GET /api/mentorship/bookings/me`. |
| Student starts subscription checkout | Admin `PLAN_SELECTED`, with a pending payment, plan snapshot, and order ID. The subscription ID is null at this stage. |
| Payment is captured and verified | Admin `PAYMENT_SUCCESS`. Use `entity_id` for the payment ID and `metadata.order_id` for the order. The existing admin `SUBSCRIPTION_CREATED` event still identifies paid subscriptions. |
| Paid subscription activates or is cancelled | Student `SUBSCRIPTION_ACTIVATED` or `SUBSCRIPTION_CANCELLED`. Find the subscription in `GET /api/subscriptions/mine`. Verified unsuccessful payment attempts generate student `PAYMENT_FAILED` and can be retried. |
| Student confirms a rental | Admin and student `RENTAL_CONFIRMED`. Use `GET /api/rentals/orders/{order_id}` with the notification's `entity_id`. |
| Admin ships a rental or records its return | Student `RENTAL_SHIPPED` or `RENTAL_RETURNED`. |
| Student creates a profile or an admin reviews it | Admin `APPLICATION_SUBMITTED` or student `APPLICATION_APPROVED` and `APPLICATION_REJECTED`. The profile records the decision and review time. Review status is independent of login eligibility. |

An admin reviews a submitted or existing student profile using
`PATCH /api/admin/students/{user_id}/application` with `{"status":"approved"}` or
`{"status":"rejected"}`. The decision is visible on the profile response. A null status means it
is awaiting review. Identical decisions do not generate another notification.

Generate a UUID `Idempotency-Key` per intended action for `POST /api/mentorship/bookings`,
`POST /api/subscriptions/checkout`, and `POST /api/rentals/orders`. Send the same header and
request body when retrying. A replay returns the same record with 201. Reusing the key for
different input within the same operation returns 409. Razorpay retries use the provider event
ID and the recorded payment state. Inbox rows become visible when the business transaction commits.

Poll the first page and unread count when the app opens, reconnects, or regains focus. Refresh after
read actions. Within each inbox a missing token returns 401, an insufficient role returns 403, and
a missing or foreign notification ID returns 404.

To try the two-way flow in Swagger, start FastAPI and open `/docs`. Authorize the student and admin
security schemes separately. Create a mentorship booking with a UUID `Idempotency-Key`, then query
the admin inbox for `MENTORSHIP_BOOKED`. Confirm the booking using the admin mentorship PATCH
route, query the student inbox for `MENTORSHIP_CONFIRMED`, and mark the returned ID read.

Revision `d37cbca84f22` adds `student_notifications` and `student_request_keys`, each with a
foreign key to `users`. It also adds nullable application review fields to `student_profiles`
and indexes notification entity references. It preserves existing activity and admin inbox
records. Run `python -m alembic upgrade head` before starting the updated API. The notification
features use the existing database, auth, and Razorpay configuration.

Revision `a6cb83b915df` extends `admin_notifications`, migrates recipient IDs to `admin_users`, and
preserves the existing request notifications and timestamps. A unique recipient/event/entity key
prevents duplicate inbox entries. Verified purchase state and inbox rows commit together, so a
failed transaction remains retryable. Downgrading to `14590fa20dad` restores the access-request
inbox and removes business-event notifications, while leaving the underlying purchases and rentals.

## 3. API endpoints

Click **Authorize** in `/docs` and log in to call protected endpoints. List endpoints
that grow with usage accept `?limit=` (1–200, default 50) and `?offset=`.

**Paid content.** Free and Paid is set per module only (subjects and books carry no flag).
A free module is open to everyone. A paid module needs an active subscription (or trial)
or an entitlement for the module, its book or its subject. Admins see everything.
Subject-wise mock exams and MCQ Practice are open to every signed-in student (no plan or purchase
is checked for either).

**Question sets.** MCQ Practice and Mock Exam keep separate questions (`questions.section` is
`practice` or `mock_exam`). Practice questions are managed through `/api/questions` and always
belong to a module; Mock Exam questions through `/api/admin/subject-mock-exams/questions`. Each
section lists, draws, edits and deletes only its own questions.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup`, `login`, `refresh`, `logout`, `logout-all`, `forgot-password`, `reset-password`, `change-password`; `GET /api/auth/me` |
| OTP | `POST /api/otp/email/request`, `/api/otp/email/verify`, `/api/otp/phone/request`, `/api/otp/phone/verify` |
| Student profile | `POST`, `GET`, `PUT /api/students/{user_id}/profile` |
| Curriculum | Public `GET /api/curriculum` (subjects → books → optional parts → published modules in one request; each book lists its `parts` and each module its `part_id`, `null` meaning directly under the book) |
| Subjects | Public `GET /api/subjects/`, `/api/subjects/{subject_id}`; admin `/api/admin/subjects[/{subject_id}]` |
| Books | Public `GET /api/subjects/{subject_id}/books[/{book_id}]`; admin `POST/GET /api/admin/subjects/{subject_id}/books`, `GET/PUT/DELETE /api/admin/books/{book_id}`. |
| Parts (admin) | `GET/POST /api/admin/books/{book_id}/parts`, `PUT/DELETE /api/admin/parts/{part_id}`. Deleting a part keeps its modules and moves them directly under the book |
| Modules | Public `GET /api/books/{book_id}/modules[/{module_id}]`; admin `POST/GET /api/admin/books/{book_id}/modules`, `GET/PUT/DELETE /api/admin/modules/{module_id}` (`is_free`, optional `part_id` of the same book; `part_id: null` moves the module under the book) |
| Module content | Public (paid modules need access) `GET /api/modules/{module_id}/content-blocks`, `/api/content-blocks/{id}`; admin `/api/admin/modules/{module_id}/content-blocks`, `/api/admin/content-blocks/{id}` |
| Study materials | Public `GET /api/modules/{module_id}/study-materials`, `/api/study-materials/{id}`; admin `/api/admin/modules/{module_id}/study-materials`, `/api/admin/study-materials/{id}` |
| Questions (admin, MCQ Practice set) | `/api/questions[/{id}]`, `/api/question-options[/{id}]` (practice questions only; a Mock Exam question answers `404`) |
| Mock exams (admin) | `/api/mock-exams[/{exam_id}]`, `/api/mock-exam-questions`, `/api/mock-exam-questions/exam/{exam_id}[/question/{question_id}]` |
| Mock exams (student) | `GET /api/student/mock-exams[/{exam_id}]` (published only) |
| Exam attempts (student) | `POST/GET /api/student/exam-attempts/`, `GET /{attempt_id}`, `GET /{attempt_id}/questions` (no answer key until submitted), `PUT/GET /{attempt_id}/answers`, `POST /{attempt_id}/submit`. Scored on the server; the timer (`expires_at`) is enforced and late answers are ignored |
| Subject-wise mock exams (student) | `GET /api/student/subject-mock-exams/subjects[/{subject_id}[/books]]` (active exams, question count, time limit, ready questions per subject/book); `POST /attempts` (`subject_id`, `book_id` for per-book subjects such as Technical Subject; 201 new random paper, 200 resumes the running one, 409 when the bank is too small or another exam is running); `GET /attempts` (history), `GET /attempts/active`, `GET /attempts/{id}`, `GET /attempts/{id}/questions` (no answer key), `PUT /attempts/{id}/answers` (`[{question_id, selected_option_id or null}]`), `POST /attempts/{id}/submit`, `GET /attempts/{id}/result`, `GET /attempts/{id}/review` (after the exam only). One exam at a time; the deadline is enforced on the server and expired exams are finalized with the answers saved in time |
| Subject-wise mock exams (admin) | `GET /api/admin/subject-mock-exams/configurations` (every subject: settings or defaults, ready questions per book), `PUT /configurations/{subject_id}` (`total_questions`, `duration_minutes`, `per_book`, `is_active`; running exams keep their settings; there is no pass mark, results show score and percentage); `GET /questions?subject_id=&book_id=&module_id=&search=&is_active=`, `POST /questions`, `GET/PUT/DELETE /questions/{id}` (Mock Exam set only; 2-4 options, exactly one correct; the subject is required, the book is required for per-book subjects such as Technical Subject and otherwise optional, the chapter is optional, a chapter needs its book, the chapter must belong to the book and the book to the subject; per-book exams draw only that book's questions, whole-subject exams also draw questions without a book; a question used in results is deactivated instead of deleted) |
| Practice & progress (student) | `GET /api/student/modules/{module_id}/practice-questions`, `POST /api/student/practice-answers` (instant feedback), `GET /api/student/practice-answers`, `GET /api/student/modules/{module_id}/practice-summary`, `PUT /api/student/modules/{module_id}/progress`, `GET /api/student/progress`, `GET /api/student/performance` (exam results and per-subject accuracy) |
| Admin overview | `GET /api/admin/overview` (headline counts, revenue, fleet readiness, mission duration, growth, and diagnostics) |
| Admin student details | `GET /api/admin/students` (directory), `GET /api/admin/students/{student_id}` (complete profile), and the `/rentals`, `/subscriptions`, `/mock-exams`, `/psychometric-tests`, `/learning-progress`, and `/mentorship` GET sections |
| Subscriptions | Public `GET /api/plans`; student `POST /api/subscriptions/checkout`, `POST /api/subscriptions/trial`, `GET /api/subscriptions/mine`; admin `GET/POST /api/admin/plans`, `PATCH /api/admin/plans/{id}`, `GET /api/admin/subscriptions`, `POST /api/admin/subscriptions/{id}/cancel` |
| Rentals | `GET /api/rentals/products[/{id}]`; admin `POST/PATCH /api/rentals/products`; student `POST /api/rentals/orders` (dates, items, shipping address), `GET /api/rentals/orders/mine`, `GET /api/rentals/orders/{id}[/history]`; admin `GET /api/admin/rentals/orders`, `POST /api/admin/rentals/orders/{id}/status` for shipping and return |
| KYC documents | Student `POST /api/rentals/kyc-documents` (PDF/JPEG/PNG, multipart), `GET /api/rentals/kyc-documents/mine`, `GET /api/rentals/kyc-documents/{id}/download` (short-lived link); admin `GET /api/admin/rentals/kyc-documents?user_id=` |
| Mentorship | Public `GET /api/mentorship/purposes` (active purposes with prices), `GET /api/mentorship/booking-window` (today to one calendar month ahead, 10:00-22:00 IST, durations 30/60/90/120 min); student `GET /api/mentorship/purposes/{id}/availability?session_date=&duration_minutes=`, `POST /api/mentorship/bookings` (`purpose_id`, `session_date`, `start_time` on the hour or half hour, `duration_minutes`; bookings of the same purpose cannot overlap; no online payment), `GET /api/mentorship/bookings/me`, `POST /api/mentorship/bookings/{id}/cancel`; admin `GET/POST /api/admin/mentorship/purposes`, `PUT /api/admin/mentorship/purposes/{id}`, `GET /api/admin/mentorship/bookings?status=&limit=&offset=` (`{items, total}` with the student's name, email and mobile and the purpose and price at booking time), `GET/PATCH /api/admin/mentorship/bookings/{id}` (status pending/confirmed/unavailable/completed/cancelled, move to an agreed date and time, meeting link). No email is sent: when a mentor is unavailable the admin marks the booking `unavailable` and contacts the student personally |
| Psychometric assessments | Admin `POST/GET /api/admin/psychometric/assessments`, `PUT/PATCH/DELETE /api/admin/psychometric/assessments/{id}` and question management; student `GET /api/psychometric/assessments`, start and submit attempts, view results and history; provider `POST /api/psychometric/webhook` |
| News | Logged-in `GET /api/news`, `/api/news/slug/{slug}`; admin `POST /api/news`, `/api/news/admin[/{id}]` |
| Orders & payments | `GET /api/orders/mine[/{id}]`; admin `/api/orders/admin[/{id}]`, `PATCH /api/orders/admin/{id}/status`; `POST /api/payments/create-order`, `/api/payments/verify`, `/api/payments/webhook` (Razorpay, signature-checked), `GET /api/payments/mine[/{id}]`, admin `GET /api/payments/admin`, `POST /api/payments/admin/{id}/refund` (full refund through the Razorpay Refund API; ends the subscription, purchased access and mentorship session it paid for) |
| Entitlements | `GET /api/entitlements/mine[/{id}]`; admin `/api/entitlements/admin[/{id}]` |

### Student dashboard

Use a student access token for the following `GET /api/students/dashboard` endpoints.

| Path suffix | Response |
|---|---|
| `/overview` | Student summary, active subscription or `null`, published chapter counts, practice accuracy, finished mock exam count and best score as a percentage |
| `/continue-learning` | Most recently accessed published chapter, or `null` before the student records progress. The frontend records opens and completions with `PUT /api/student/modules/{module_id}/progress`. Chapter progress is 0% when started and 100% when completed |
| `/syllabus-progress` | Published chapter totals and completed, remaining and percentage values for each active subject |
| `/recent-mock-exams` | Attempts from both mock exam flows, newest start first. Accuracy uses answered questions. Score percentage uses the entire paper |
| `/upcoming-exams` | Stored future scheduled exams, earliest first, with the local date and time in IST |
| `/performance` | Answer counts and accuracy from practice and finalized mock exams, subject rankings and daily history in IST |

Performance counts each recorded practice response and each answered question in a finalized mock
exam. Unanswered questions are excluded from accuracy. Accuracy is `null` when there are no answers.
The weakest subjects have accuracy below 70%.

Apply `python -m alembic upgrade head` before deploying these routes. The schedule starts empty.
To publish authorized exam dates, import records into `exam_schedules` with `id` (UUID), `subject_id`,
`name`, `scheduled_at` (a timezone-aware timestamp) and `status` set to `scheduled`.
Previously scored legacy mock exams return total marks when the stored score and percentage identify
the original total. Ambiguous historic totals are `null`. The scoring flow saves total marks for future results.

- `GET /api/psychometric/status` returns the latest attempt and its result status. `GET /api/psychometric/results/latest` returns the latest completed result. Both accept `assessment_type` and return `null` when the student has no matching record.
- `GET /api/rentals/my-orders` and `GET /api/rentals/{order_id}` provide the student's rental orders. Each item includes its current product image reference when available.
- `GET /api/mentorship/my-bookings` lists the student's bookings. `GET /api/mentorship/upcoming-sessions` lists future pending and confirmed sessions. The session topic is `purpose_name`. An admin can assign a mentor by setting `mentor_name` on `PATCH /api/admin/mentorship/bookings/{booking_id}`. Unassigned sessions have `mentor: null`.

### Refer & Earn

Apply `python -m alembic upgrade head` and set `REFERRAL_FRONTEND_BASE_URL` to the public student
portal URL. It defaults to `http://localhost:3000` for local development.

| Student endpoint | Response |
| --- | --- |
| `GET /api/referrals/code` | `referral_code` and `referral_link` pointing to `/signup?ref=<code>` |
| `GET /api/referrals/overview` | Total, pending and successful referral counts, plus credited reward totals by currency |
| `GET /api/referrals/history` | Referral activity with statuses and recorded dates |
| `GET /api/referrals/rewards` | Reward entries with currency, decimal amount as a string, and credit status |

The four `GET` endpoints require a student access token. The signup client submits the link's
`ref` value as `referral_code` in `POST /api/auth/signup`. It can precheck the code through
`POST /api/referrals/validate` using the same field.

A captured subscription payment that meets `REFERRAL_MIN_SUBSCRIPTION_VALUE` makes the referral
eligible. The minimum defaults to `100.00` INR. Administrators review referrals at
`/api/admin/referrals` and approve or reject them with `POST /api/admin/referrals/{id}/approve`
or `POST /api/admin/referrals/{id}/reject`. Approval records a `pending_credit` reward using
`REFERRAL_REWARD_AMOUNT` and `REFERRAL_REWARD_CURRENCY` (defaults `500.00` and `INR`). Refunding
the qualifying order through the admin payment API voids the referral and its recorded reward.
The referral-order migration also checks historical captures against the configured minimum and
marks matching pending referrals eligible. Existing eligible and approved referrals gain an order
link when the recorded payment history identifies one qualifying order.

### Rental booking

Configure each product with `price_per_day`, optional `max_duration_days`, `deposit_required`, and
`deposit_amount` in INR. The existing `security_deposit` input is also accepted.

1. Review charges with `POST /api/rentals/quote`. Send `start_date`, `duration_days` or the inclusive
   `end_date`, and `items: [{product_id, quantity}]`.
2. Confirm using `POST /api/rentals/orders` with the dates and items, plus `shipping_address`. Send the
   quote's optional `quote_revision` to reject pricing changes since review. The server rechecks stock
   and computes the price inside the booking transaction.
3. The response has `status: "confirmed"` and `payment_status: "unpaid"`. It contains the rental charge,
   deposit, payable total and item price snapshots. New bookings reserve stock and send a confirmation
   notification. Previously created Razorpay payments can still be verified.

Send the same UUID `Idempotency-Key` on retries. Requests without a key replay an identical booking
for the same student. Use a fresh key for an intentionally separate booking with identical details.
Admins advance `confirmed` → `shipped` → `returned`. A return releases stock. Both rental lists support
`status=all|pending|confirmed|shipped|returned|cancelled`, with `pending` and legacy statuses retained for history.

### Student detail filters

The directory accepts `search` (student code, account UUID, name, email, or phone), `account_status`,
`subscription_status` (`active`, `upcoming`, `expired`, `cancelled`, or `none`), inclusive IST dates
`registered_from` and `registered_to`, `sort_by`, `sort_order`, `limit`, and `offset`.
`rental_status` filters the latest booking, and `assessment_activity` accepts
`any|none|in_progress|completed` with an optional `assessment_type`. The response keeps its array shape
and includes `X-Total-Count`, `X-Limit`, and `X-Offset` headers. Each entry summarizes subscription
status, latest rental status, assessment count, and most recent assessment time. Detail paths accept
the account UUID or public student code. The directory and detail views are available to authenticated admin
accounts. Use `/api/admin/students/{id}/assessments` for assessment history. Existing account status and
application review operations require a Super Admin.

Subscription history includes stored plan details, effective statuses, and payment records. Plan duration
uses the existing `duration_days` setting. Monthly, half-yearly, and annual are represented by 30, 180,
and 365 days respectively. Learning views report actual study activity. Explicit course enrollment, subject
selection, and tutor assignments have no source records in the current schema and are returned as null.

### Strategic Command Center

`GET /api/admin/overview` retains the existing headline counters and adds structured analytics.
Use inclusive IST `start_date` and `end_date` with `granularity=day|week|month`. The default is the
latest 30 calendar days. The window applies to the trend and mock exam duration. Weeks begin Monday.

- Revenue comes from verified captured payment records with a transaction ID and payment timestamp,
  excluding refunds. Month-to-date uses the first day of the current IST month. The settlement summary
  includes recorded refunds. Gateway payouts and settlement reconciliation need a settlement feed.
- Active users count distinct students with recorded practice answers, module starts or completions,
  mock exam starts, and assessment starts or submissions. Fleet counts use rolling 24-hour, 7-day,
  and 30-day windows. Trend points use the selected calendar buckets.
- The mock exam average uses completed legacy and submitted subject mock attempts with valid durations
  ending before their deadline. Live presence and authenticated learning and flight-deck session
  durations are null until the clients provide heartbeat and session start/end telemetry.
- Diagnostics check PostgreSQL and the in-app rental and notification stores. Authentication reflects
  authorization of the current request. Payment status reflects verified webhook processing in the
  past 24 hours. Real-time gateway availability and outbound notification delivery are unmeasured.

## 4. Project structure

```text
app/
├── main.py              App, CORS, routers, health checks
├── promote_admin.py     CLI: create a Super Admin account (password set by emailed code)
├── api/                 One router per area (+ deps.py: DB session and current-user checks)
├── core/                config.py, database.py, jwt.py, email.py (SMTP), sms.py (Twilio)
├── models/              One SQLAlchemy model per table
├── schemas/             Pydantic request/response models
├── repositories/        Database queries used by the services
└── services/            Business rules (auth, OTP, books, modules, exams, payments, rentals, ...)
alembic/versions/        Database migrations (Alembic owns the schema)
tests/                   Unit tests, plus PostgreSQL integration tests (section 6)
```

## 5. Database migrations

```powershell
python -m alembic current            # revision the database is at
python -m alembic upgrade head       # apply missing migrations
python -m alembic check              # confirm models and migrations match
```

New migrations add CHECK constraints as `NOT VALID`: new writes are checked, existing
rows are not. After cleaning any old values you can run
`ALTER TABLE <table> VALIDATE CONSTRAINT <name>;` to cover them too.

## 6. Integration tests (real PostgreSQL)

These tests run the full API against a throwaway database and **wipe it**, so they
only run when `FLY_STABLE_TEST_DATABASE=1` and the database name contains `test`. They also refuse
any server other than this machine (`localhost`), so a hosted database such as Neon or RDS is never
dropped by accident; for a throwaway hosted database set `FLY_STABLE_TEST_DATABASE_REMOTE=1` as well.
If `.env` has a `DATABASE_URL`, comment it out first: it would override the `DB_*` values below.

```powershell
python -m pip install -r requirements-dev.txt
# create an empty local database named flystable_test first
$env:FLY_STABLE_TEST_DATABASE = "1"; $env:DB_NAME = "flystable_test"; $env:DB_HOST = "localhost"; $env:DB_SSLMODE = "disable"
python -m unittest discover -s tests -v
```

S3 and Razorpay are mocked in these tests; no real credentials are used.

Run the Command Center lifecycle and concurrent-review checks with
`python -m pytest tests/test_admin_access.py tests/test_migrations.py`. Set `TEST_DATABASE_URL`
to an empty local test database and leave `FLY_STABLE_TEST_DATABASE` unset for this run.

## 7. Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request with Python 3.12 and a PostgreSQL 16
service: pyflakes, unit tests, the integration tests, migrations up, down and up again plus
`alembic check`, the demo seed run twice (and its refusal in production), and `pip-audit`.
