import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.{ts,tsx}"] },
  resolve: {
    alias: { "@shot2react/shared": path.resolve("packages/shared/src") },
  },
});
