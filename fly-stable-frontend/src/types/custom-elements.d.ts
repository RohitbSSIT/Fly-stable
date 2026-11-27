/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DetailedHTMLProps, HTMLAttributes } from "react";

type El = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, any>;

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      /** Scroll-driven 3D aircraft build (src/lib/design/fs-build.js). */
      "fs-build": El;
      /** Feature demo boxes (src/lib/design/fs-featbox.js). */
      "fs-featbox": El;
      /** CX-3 flight computer keypad (src/lib/design/fs-keypad.js). */
      "fs-keypad": El;
      /** Final Call runway take-off (src/lib/design/fs-departure.js). */
      "fs-departure": El;
    }
  }
  // The design sets CSS custom properties inline.
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}
