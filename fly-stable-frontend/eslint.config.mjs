import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The student/admin portal (src/portal) was built and tested as a Vite app under these rules
  // (its former eslint.config.js). The React Compiler checks in Next's preset would mean
  // rewriting working pages, so the portal keeps its original rule set.
  {
    files: ["src/portal/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react/no-unescaped-entities": "off",
      "react/display-name": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/static-components": "off",
      "react-hooks/immutability": "off",
      // React Router owns navigation in the portal; links to Next.js pages are full page loads on purpose.
      "@next/next/no-html-link-for-pages": "off",
      // The portal renders in the browser only; its images are small static logos and photos.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
