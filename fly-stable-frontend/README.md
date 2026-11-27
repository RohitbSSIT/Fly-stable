# Fly Stable — Next.js Website and Portal

This project combines the approved Fly Stable landing page with the Next.js
application for authentication, student portal and admin functionality.

## Original Landing Page

The authoritative landing-page source is `Fly_Stable_Final.html`,
supplied in `Fly_Stable_Final_Package(1).zip`.

The original HTML export is preserved at `public/legacy/index.html` and
displayed through `src/components/LegacyLanding.jsx`.

Keeping this page intact preserves its original layout, styling, embedded
JavaScript, aircraft animations, scrolling effects and interactions.

## Application

The Next.js App Router manages the website and application routes, including
login, sign-up, dashboard, student portal and admin functionality.

## Backend Integration

The application connects to the FastAPI backend through `/api` using
`BACKEND_URL` in `.env.local`.

See the backend repository:
https://github.com/flystable123/fly-stable-backend

## Development

Install dependencies:

`npm install`

Start the development server:

`npm run dev`

Create a production build:

`npm run build`

## Environment

Copy `.env.example` to `.env.local` and configure the backend URL and
optional Google and Apple sign-in client IDs.
