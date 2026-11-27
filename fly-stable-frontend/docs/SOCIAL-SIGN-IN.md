# Google and Apple sign-in

Students can sign in and sign up with Google or Apple. The code is complete in both repositories.
`/login` and `/signup` always show **Continue with Google** and **Continue with Apple** above the
email / phone form. A configured provider signs in for real (Google draws its own official button
there); a provider without a client ID explains on click that it is not set up yet (in development
the message names the missing variables). Administrator pages (`/admin/login`, `/admin/signup`)
never offer social sign-in.

Firebase is **not** used or needed: the browser talks to Google / Apple directly and our FastAPI
backend verifies the result, so student accounts stay in our own database.

## How it works

1. The browser loads Google Identity Services or Sign in with Apple and gets a signed ID token.
2. The frontend posts it to the backend: `POST /api/auth/oauth/google` or `/api/auth/oauth/apple`.
3. The backend checks the token's signature (the provider's published keys), audience (our client
   ID), issuer, expiry and nonce, then signs in the linked student, links a matching student account,
   or starts sign-up (`POST /api/auth/oauth/complete` asks for the mobile number, verified by OTP).

No provider secret is needed: client IDs are public, and the backend only verifies tokens.

## 1. Google

1. Open Google Cloud Console → **APIs & Services** → **OAuth consent screen**. Choose *External*,
   fill in the app name, support email and the domain, and publish it.
2. **Credentials** → **Create credentials** → **OAuth client ID** → application type **Web application**.
3. **Authorized JavaScript origins**: add `http://localhost:3000` (local) and your site, e.g.
   `https://www.example.com`. No redirect URI is needed (the button uses a popup).
4. Copy the client ID (`…apps.googleusercontent.com`).

## 2. Apple (needs an Apple Developer account)

1. **Certificates, Identifiers & Profiles** → **Identifiers** → create an **App ID** with
   *Sign in with Apple* enabled.
2. Create a **Services ID** (for example `com.example.web`). This Services ID is the client ID.
3. Edit the Services ID → *Sign in with Apple* → **Configure**: choose the App ID, add your domain
   (e.g. `www.example.com`) and the return URL `https://www.example.com/login`.
4. Apple accepts only HTTPS domains, not `localhost`: test Apple on a deployed HTTPS site (or an
   HTTPS tunnel to your machine).

## 3. Configure both apps (same values in both)

Frontend `.env.local` (compiled into the build: rebuild after changing):

```
NEXT_PUBLIC_GOOGLE_CLIENT_ID=<Google client ID>
NEXT_PUBLIC_APPLE_CLIENT_ID=<Apple Services ID>
```

Backend `.env` (tokens must be issued to exactly these IDs):

```
GOOGLE_CLIENT_ID=<Google client ID>
APPLE_CLIENT_ID=<Apple Services ID>
```

Restart the backend and the Next.js server (or rebuild for production).

## Accounts and duplicates

- A provider account is linked once (`oauth_identities`: provider + subject) and always signs in
  to the same student, even if its email changes later.
- A new provider account whose verified email matches an existing student is linked to that student
  (no second account); its password and phone OTP login keep working.
- Google and Apple with the same email end up on the same student account.
- A brand-new email creates a student only after the mobile number is verified by OTP; repeating the
  sign-up, or using a phone number another student has, is refused (409).
- Social sessions are ordinary student sessions: httpOnly refresh cookie, refresh rotation, logout.

## 4. Check it

1. Open `/login`: **Continue with Google** and **Continue with Apple** appear above the form.
2. Sign in with a Google account whose email has no student account yet: you are asked for your
   mobile number, verify the OTP, and land on `/dashboard`.
3. Sign out and sign in again with the same Google account: you go straight to `/dashboard`.
4. `/admin/login` shows no social buttons; administrators sign in with email and password only.
