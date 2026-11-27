# Fly Stable source analysis

## Files inspected

- `Fly_Stable_Final_Package(1).zip` (8,788,249 bytes).
- The ZIP's `Fly_Stable_Final__7_.html` (6,726,628 bytes).
- `departure-background.mp4` (2,542,697 bytes), `departure-background.webm` (1,270,878 bytes), and `departure-poster.jpg` (37,227 bytes).
- The standalone Library copy named `Fly_Stable_Final__7_.html` was 1 byte and was not treated as a valid source.

## What the HTML contains

The HTML has a small bootloader plus large embedded `__bundler/manifest` and `__bundler/template` payloads. The template is a compiled page/runtime export. It is not a standard React component tree or a conventional Next.js source project. The design, content, CSS and interaction logic are packed into the runtime payload.

## Why the landing page is preserved as a static source document

The Next.js homepage renders `/legacy/index.html` in a same-origin iframe. This retains the supplied landing page's DOM generation, design and animation behaviour instead of approximating it with new JSX. The exported document has a small navigation bridge so its login/signup links navigate to the top-level Next.js routes.

## Native Next.js additions

The app router, metadata, login/signup UI, Firebase client initialization and dashboard starter route are Next.js/React files under `src/`. Real social sign-in requires the corresponding Firebase provider configuration. Google and Apple buttons are present, but they do not fake successful authentication when Firebase is not configured.
