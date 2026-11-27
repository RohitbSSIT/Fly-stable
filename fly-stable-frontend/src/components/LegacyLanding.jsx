/**
 * The supplied landing page is a 6.7 MB bundled HTML/runtime export, not a
 * component-based React source tree. Keeping it as a same-origin document
 * preserves its exact DOM, CSS, aircraft/scroll animations and interactions.
 * The Next.js app owns routing and authentication around this original page.
 */
export default function LegacyLanding() {
  return (
    <main className="legacy-shell" aria-label="Fly Stable website">
      <iframe
        className="legacy-frame"
        src="/legacy/index.html"
        title="Fly Stable aviation learning website"
        allow="autoplay; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </main>
  );
}
