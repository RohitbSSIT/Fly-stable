# Landing-page section source map

The supplied HTML is a single generated runtime export. The requested landing sections (Navbar, Hero, ReadyForDeparture, Roadmap, Subjects, Mentors, Tutors, OfficialNews, FAQ and Footer) are embedded in `public/legacy/index.html` and are rendered by `LegacyLanding.jsx` as one preserved document. They are intentionally not represented by empty React placeholder files. Splitting this generated bundle into separate JSX components requires a separate reverse-engineering/rebuild pass and can change its exact output.

Authentication is native Next.js/React code under `auth/`.
