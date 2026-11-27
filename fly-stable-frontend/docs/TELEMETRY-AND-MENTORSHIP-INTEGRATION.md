# Fly Stable portal integration report

The local FastAPI OpenAPI document and the sibling backend source were used to verify the API contract. The attachment contained the written brief. The Analytics layout follows its aviation telemetry design requirements.

## Frontend delivered

- `/analytics` shows proficiency, the latest eight scored attempts with an average line, a subject skill blueprint, available readiness results, and subject-level practice errors. Filter Matrix applies the supported scopes locally. Export Telemetry downloads the current selection as JSON. Diagnostic links open the selected subject in the existing `/practice` flow.
- The Tutors tab at `/admin` opens the selected mentorship booking in a centered dialog. Existing status, schedule, and meeting-link actions are available there. Direct booking links from notifications still open the standalone record.
- `/experts`, `/dashboard`, and the admin booking queue refresh server records while visible and on return to the tab. A completed record suppresses Join Session. The dashboard also excludes elapsed sessions from the upcoming summary using the scheduled end time in IST.
- `/dashboard/referrals` opens on navigation, refresh, and after student sign-in. The page and dashboard explain temporary unavailability in student-facing language.

Existing portal navigation, authentication, API request handling, page states, score charts, booking actions, and practice flow were reused.

## Confirmed endpoints

| Screen | Endpoint | Data used |
| --- | --- | --- |
| Analytics | `GET /api/student/performance` | Recent scored mock attempts and practice totals by subject |
| Analytics | `GET /api/students/dashboard/performance` | Student answer totals, subject accuracy, and server-identified weak subjects |
| Analytics | `GET /api/students/dashboard/syllabus-progress` | Completed and total chapters by subject |
| Student Mentorship and Dashboard | `GET /api/mentorship/bookings/me` | The authenticated student's booking records |
| Student Mentorship | `GET /api/mentorship/bookings/me/{booking_id}` | One booking owned by the authenticated student |
| Admin Tutors booking queue | `GET /api/admin/mentorship/bookings` | Paginated booking list and supported status filter |
| Admin booking dialog and notification detail | `GET /api/admin/mentorship/bookings/{booking_id}` | Booking details, including the mentor name when assigned |
| Admin booking actions | `PATCH /api/admin/mentorship/bookings/{booking_id}` | Existing status and schedule updates |

## Backend requirements

The paths below are proposed contract names for missing capabilities. The frontend uses the confirmed routes above.

| Proposed endpoint or change | Required contract |
| --- | --- |
| `GET /api/students/me/referrals/overview` | Authenticated student's total, successful, and pending referrals, total reward amount with currency, and available reward balance when supported |
| `GET /api/students/me/referrals/code` | Student's canonical referral code and shareable URL |
| `GET /api/students/me/referrals/history` | Paginated records with referral reference, permitted display name, referral date, status, subscription eligibility, reward amount and currency, reward status, and the recorded milestone events with timestamps |
| `GET /api/students/me/referrals/rewards` | Paginated transactions with transaction ID, referral reference, amount, currency, type, transaction date, reward status, and credit date |
| Referral attribution and optional validation, such as `POST /api/referrals/validate` | Register a valid referral code through the supported signup flow. An optional validation response would return eligibility and a safe reason on failure. A shared link must resolve to a supported signup flow. |
| `GET /api/admin/tutors/{tutor_id}` and a corresponding tutor list with stable IDs | Authorized tutor profile with name, profile image, email, permitted phone, qualifications, specialization, experience, subjects, bio, availability, account status, creation date, and mentorship associations where recorded. The current Tutors tab lists bookings and the booking contract supplies only the assigned mentor's name. |
| Server-driven mentorship completion | Persist the transition from confirmed to completed after the scheduled end time using the server's mentorship timezone. Return `completed_at` with a timezone in student and admin booking responses. Document `rejected` as a distinct status if that state is supported. The current API supports an independent `unavailable` state and manual completion. |
| `GET /api/students/me/analytics/telemetry` or additions to the existing performance APIs | Return time per answered question, active practice time, dated and classified assessment records with stable subject IDs, supported filter dimensions, and equivalent filtered aggregates. The existing endpoint returns up to 100 recent mock attempts and identifies their subjects by name. Performance comparisons require comparable periods. |
| `GET /api/students/me/analytics/readiness` | Configured target values, units, observed results, and statuses for score consistency, syllabus coverage, and speed margin. Identify targets as Fly Stable criteria. |
| `GET /api/students/me/analytics/error-taxonomy` | Stable topic and practice IDs, topic names, error and attempt totals, accuracy, and a defined stability percentage. |
| `GET /api/students/me/analytics/export` if server export is required | Authenticated CSV or equivalent file honoring the same date, subject, assessment-type, and exam-type scope. The browser can export the telemetry it has already loaded. |

Referral history, copying, sharing, reward balances, and statistics require the referral APIs above. The student page and dashboard use a temporary-availability state until those records are available. Student and admin mentorship views revalidate existing server records and can display the completion timestamp when returned.

## Files

| Change | Files |
| --- | --- |
| Added | `src/app/(portal)/dashboard/referrals/page.tsx`, `src/lib/studentAnalyticsApi.ts`, `src/portal/components/common/MentorshipStatus.tsx`, `src/portal/hooks/useMentorshipRefresh.ts`, `src/portal/lib/telemetry.ts`, `src/portal/pages/Analytics.test.tsx`, `src/portal/pages/Referrals.test.tsx`, and this report |
| Updated | `src/lib/api.ts`, `src/lib/auth/redirect.ts` and its test, `src/portal/components/ui/Charts.tsx`, `src/portal/pages/Analytics.tsx`, `AdminDashboard.tsx`, `Dashboard.tsx`, `DGCAQuestionsSolvingPractice.tsx`, and `Experts.tsx` and their tests, plus `Referrals.tsx` and `StudyHub.test.tsx` |

Two existing StudyHub tests now render inside the router context used by the live page.

## Verification

- Vitest passed 258 tests across 32 files with two workers and a 20-second test timeout. Coverage includes analytics export and filters, diagnostic links, admin modal actions, booking status refresh and completion display, and the referral route and availability state.
- The production build, its TypeScript check, ESLint in quiet mode, and `git diff --check` passed.
- Chrome smoke tests at 1440, 820, and 390 CSS pixels checked Analytics, Filter Matrix, the admin booking list and dialog, and Refer & Earn for horizontal overflow using controlled authenticated API responses.
- Backend contract verification used the running local API's OpenAPI document. Live authenticated referral and tutor-profile verification and live automatic completion require the missing backend capabilities listed above.
