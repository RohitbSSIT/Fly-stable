# Fly Stable web app — integration notes

How the public website, the login pages, the student portal and the admin panel run as one Next.js
app on top of the FastAPI backend.

## Sources

| Part | Source |
| --- | --- |
| Public website, login / sign-up design, branding, navbar | `fly-stable-frontend` `main` @ `c13b13f` |
| Student portal and admin panel | `fly-stable-frontend` `feature/fly-stable-live-website` @ `4bd9b9e` (already built against this backend) |
| API contract | `fly-stable-backend` `development` @ `5df17f3` (read only; nothing in the backend was changed) |

`integration/public-site-portal` (`4743e16`) was not used: its portal signs in with Firebase and calls
Express endpoints (`/api/session-login`, `/api/csrf-token`, …) that this backend does not have.

## Architecture

```
src/app/(site)/layout.tsx      root layout #1: globals.css (design stylesheet)
  page.tsx, about/, features/, mentors/, news/, rental/     public website (unchanged)
  (auth)/layout.tsx            one AuthScreen for /login, /signup, /admin/login, /admin/signup
  [...missing]/ + not-found.tsx                              404 for unknown URLs
src/app/(portal)/layout.tsx    root layout #2: portal.css (Tailwind, portal theme)
  dashboard/ study/ practice/ exams/ rentals/ analytics/ experts/ profile/ plans/ privacy/ security/ admin/
                               each page mounts the portal (React Router), in the browser only
```

- The two root layouts keep the two stylesheets apart. Moving between them (for example from
  `/login` to `/dashboard`) is a full page load, which Next.js does on its own for links and which
  the code does with `window.location` elsewhere (`src/lib/auth/redirect.ts`).
- Inside the portal, React Router handles navigation between portal pages without reloading.
- `/api/*` is proxied to `BACKEND_URL` (`next.config.ts`), so the browser only talks to the site's
  own origin. Paths ending in `/` keep their slash (FastAPI routes such as
  `/api/student/exam-attempts/` need it); every other path still redirects `/x/` → `/x`.

### Sessions

- Login returns an access token (30 min). It is kept **in memory only**.
- The backend sets the refresh token as an httpOnly cookie, `fs_refresh` (path `/api/auth`). Page
  scripts cannot read it, and through the proxy it is a first-party cookie.
- Every request sends `X-Requested-With: fly-stable`. The backend only accepts the cookie together
  with that header (CSRF protection).
- `localStorage.fs_session = "1"` only records that a session cookie may exist, so signed-out
  visitors make no API calls. It is not a credential.
- After login the browser loads the portal page. The portal gets a fresh access token with the
  cookie (`POST /api/auth/refresh`) and loads the account (`GET /api/auth/me`).

### Roles

- Sign-up always creates a **student** account (the backend ignores and never accepts a role).
- Administrators are promoted on the backend server by an operator:
  `python -m app.promote_admin <email>`. There is no API or browser path for it.
  `/admin/signup` explains this to visitors.
- The login pages send students to `/dashboard` and admins to `/admin`. `?next=` is honoured only
  for portal paths the role can open (`safeNextPath` / `destinationAfterLogin`).
- `/admin/login` signs a non-admin account straight back out.
- The portal hides pages by role. The backend enforces roles on every request: admin APIs answer
  403 to students.

## API used by the new login pages

| Feature | Endpoint (backend `development`) |
| --- | --- |
| Email + password login | `POST /api/auth/login` (form: `username`, `password`) |
| Phone code login | `POST /api/otp/phone/request` → `POST /api/otp/phone/verify` (`purpose: login`; returns tokens for verified accounts) |
| Sign-up | `POST /api/auth/signup` (`name`, `email`, `phone`, `password`, `password_confirmation`) |
| Verify sign-up | `POST /api/otp/{email,phone}/verify` (`purpose: registration`); resend with `/api/otp/{channel}/request` |
| Forgot / reset password | `POST /api/auth/forgot-password` → `POST /api/auth/reset-password` |
| Google / Apple | `POST /api/auth/oauth/{provider}`, `POST /api/auth/oauth/complete` (only when client IDs are set) |
| Current account | `GET /api/auth/me` |
| Session refresh / logout | `POST /api/auth/refresh`, `POST /api/auth/logout` |

The portal's own API calls are unchanged from `4bd9b9e`. All 96 client calls in `src/lib/api.ts` were
checked against the backend's routes and request models at `5df17f3`.

Phone numbers: the backend matches numbers exactly as stored. The login pages send the 10-digit
national number (as the demo accounts store it). `+91 98765 43210`, `098765…` and similar inputs are
normalised to that form.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `BACKEND_URL` | server, **build time** | Backend origin for the `/api` proxy. Development default: `http://127.0.0.1:8000`. |
| `NEXT_PUBLIC_API_URL` | browser | Optional: call the backend directly instead of through the proxy. Leave empty normally. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | browser | Optional Google sign-in. Must equal the backend's `GOOGLE_CLIENT_ID`. |
| `NEXT_PUBLIC_APPLE_CLIENT_ID` | browser | Optional Apple sign-in. Must equal the backend's `APPLE_CLIENT_ID`; redirect URI `<origin>/login`. |

None of these is a secret. Never put secrets in `NEXT_PUBLIC_*` variables: they are compiled into the
browser bundle. See `.env.example`.

## Deployment checklist

1. Build with `BACKEND_URL` set (`BACKEND_URL=https://… npm run build`). Rewrites are fixed at build time.
2. Serve the site over HTTPS. In production the backend marks the refresh cookie `Secure`.
3. **Client IP for rate limits.** The backend limits login failures, sign-ups, codes and refreshes per
   client IP (`request.client.host`). The Next.js proxy does not add `X-Forwarded-For`. Without
   further setup, every visitor would share the web server's IP. For example, 300 refreshes per
   15 minutes would then be shared by everyone. To fix this:
   - put the site behind a platform or load balancer that sets `X-Forwarded-For` (most do: Vercel,
     Cloud Run, nginx with `proxy_add_x_forwarded_for`);
   - run the backend with `--proxy-headers --forwarded-allow-ips=<web server / load balancer addresses>`
     (backend README);
   - keep the backend reachable only through those addresses, so clients cannot spoof the header.
4. `CORS_ORIGINS` on the backend is only needed for origins that call it directly. Through the proxy,
   requests are same-origin. Cross-site preflights are still forwarded to the backend, and it rejects them.
5. Google: add the site origin to the OAuth client's authorised JavaScript origins. Apple: register
   `<origin>/login` as the redirect URI.
6. Security headers are set in `next.config.ts`: `X-Frame-Options`, `X-Content-Type-Options`,
   `Referrer-Policy`, `Cross-Origin-Opener-Policy` and `Permissions-Policy`. A Content Security Policy
   is not set yet (see follow-ups).

Direct mode (`NEXT_PUBLIC_API_URL`): the backend must list the site origin in `CORS_ORIGINS`. If the
API is on another site (not a subdomain of the same domain), the refresh cookie becomes third-party.
It then needs `REFRESH_COOKIE_SAMESITE=none` + HTTPS, and some browsers block it. Prefer the proxy or
an `api.` subdomain.

## Tests

```bash
npm run lint        # no errors or warnings
npm run typecheck
npm test            # Vitest: API client, redirects, validation, auth screen flows, portal components
npm run build
```

The auth screen tests replace the API module. They check the requests the screen sends and where it
navigates, not the backend.

### End-to-end with the real backend (manual, local)

Use a local database only, never production data.

1. Backend: start PostgreSQL (or use a hosted one via `DATABASE_URL`) and run migrations
   (`python -m alembic upgrade head`; without them every API call, login included, answers 500 and
   the backend log says the schema is not up to date). Seed the demo accounts if you want them:
   `python -m app.seed_demo` (creates `admin.demo@example.com` / `student.demo@example.com`, see the
   backend README). Then start it on `:8000` with `OTP_DELIVERY_MODE=console`, so codes appear in the
   backend console.
2. Web: `npm run dev` and open `http://localhost:3000`.
3. Check:
   - sign up, then verify with the console codes; you land on `/dashboard`;
   - log out → `/`;
   - log in as the student → `/dashboard`; open `/admin` → "Restricted Area";
   - `/admin/login` with the student → refused;
   - with the admin → `/admin`;
   - forgot password with the console code;
   - phone code login;
   - reload a portal page → still signed in;
   - log out → portal pages ask for login again.

## Follow-ups

- Content Security Policy. It must allow Google Identity Services, Apple JS, Razorpay checkout and
  the design's inline styles. (All fonts are self-hosted: `public/fonts` for the website and the
  `@fontsource-variable` packages for the portal.)
- Compress `public/logo.png` (3.4 MB, carried over from the portal).
- The portal (`src/portal`) is linted with its original rule set (see `eslint.config.mjs`). Moving it
  to the React Compiler rules means refactoring some effects and refs.
- "Remember me" was removed from the login form. The backend has no such option: the refresh cookie
  lasts `REFRESH_TOKEN_EXPIRE_DAYS` until logout.

## Rental booking and student information

The student rental desk loads products from `GET /api/rentals/products`. Products marked `allows_no_deposit` offer both deposit choices against the same stock. The no-deposit choice sends `without_deposit: true` on the rental item. The default follows the product's deposit configuration. Quantity and inclusive dates update the on-screen estimate and trigger `POST /api/rentals/quote`. The quote supplies the server-calculated duration, rental amount, deposit, order total, and revision. `POST /api/rentals/orders` sends the booking inputs and the quote revision when available, using the existing idempotency key. The order response supplies the confirmation and payment statuses independently. The frontend sends no gateway requests. Confirmation notifications come from the backend.

Order history uses `GET /api/rentals/orders/mine`, `GET /api/rentals/orders/{order_id}` and its `/history` subresource. The existing KYC endpoints remain available. Admin Rental Management uses `GET /api/admin/rentals/orders?status=confirmed|shipped|returned` and `POST /api/admin/rentals/orders/{order_id}/status` for the Shipped and Returned transitions.

Admin and Sub Admin Student Information uses `GET /api/admin/students` with search, account and subscription statuses, latest rental status, assessment activity and type, registration dates, sorting, limit and offset. The table shows the assigned student ID and links to `/admin/students/{id}`. The read-only profile uses one `GET /api/admin/students/{id}` for personal and academic information, subscription and payment history, rentals, the three assessment histories, mock exams, learning progress and mentorship.

## Strategic Command Center

The admin overview uses `GET /api/admin/overview` with `start_date`, `end_date` and `granularity`. The browser displays the backend's verified collections, activity counts, session metrics, cohort series and service diagnostics. The API round-trip is measured by the browser when the backend omits its own response time. The date window uses Asia/Kolkata.

The backend currently omits online presence, learning and overall Flight Deck session averages, and gateway settlement reconciliation. The dashboard shows these as unavailable and can display the backend's valid mock exam duration samples and refund records. A cohort with zero activity displays an empty chart state for the selected series.

## Physics, Mathematics and Personality assessments

The Student Dashboard and `/dashboard/psychometric` use `GET /api/psychometric/assessment-types` and `GET /api/psychometric/assessments?assessment_type={type}`. `/dashboard/psychometric/type/{type}` lists papers when a type has multiple published assessments. The existing instructions route reads `GET /api/psychometric/assessments/{assessment_id}`. Start, resume, save, and submit use `POST /api/psychometric/start`, `GET /api/psychometric/attempts/{attempt_id}`, `PUT /api/psychometric/attempts/{attempt_id}/answers`, and `POST /api/psychometric/attempts/{attempt_id}/submit`. The result and history views use `GET /api/psychometric/results/{result_id}` and `GET /api/psychometric/history` with `assessment_type`, `limit`, and `offset` where applicable.

The admin Assessments menu uses `GET` and `POST /api/admin/psychometric/assessments`, `PATCH` and `DELETE /api/admin/psychometric/assessments/{assessment_id}`, `GET` and `POST` on its `/questions` collection, and `PUT` and `DELETE` on individual questions. Physics and Mathematics have separate question banks and use backend marks. Admins can set `total_questions` for either paper. Personality questions have response options and use `scoring_rules` on the assessment PATCH or a configured external provider. Local rules store each option’s dimension points and the overall dimension weights. Student Information reads the three assessment histories from the unified admin student profile.

All requested assessment write and result APIs are present in the inspected backend. When `total_questions` is null, the catalog omits the effective question count for papers that use their full bank. That count appears after starting an attempt. A numeric total on every card would require an effective count in the catalog response. The backend preserves legacy combined records and the frontend displays only Physics, Mathematics and Personality. Historical raw-scored Personality records retain their attempt status and date. The Personality report uses the backend’s dedicated personality metrics.
