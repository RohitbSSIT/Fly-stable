import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit and component tests (jsdom). The Next.js build does not use this file.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
});
