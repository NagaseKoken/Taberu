import { defineConfig } from "vitest/config";

// `pnpm test` runs only offline tests; `pnpm test:live` hits the real sites.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/**/*.test.ts"], exclude: ["tests/live/**"] } },
      { test: { name: "live", include: ["tests/live/**/*.test.ts"], testTimeout: 30_000 } },
    ],
  },
});
