import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  // Bound concurrent Chromium launches alongside the Postgres integration suite.
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    maxWorkers: 2,
  },
  resolve: {
    alias: { "@shot2react/shared": path.resolve("packages/shared/src") },
  },
});
