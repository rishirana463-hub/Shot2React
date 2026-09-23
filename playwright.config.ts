import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:5183", trace: "retain-on-failure" },
  webServer: {
    command: "node --import tsx tests/e2e/server.ts",
    url: "http://127.0.0.1:5183",
    timeout: 120000,
    reuseExistingServer: false,
  },
  reporter: [["list"], ["html", { open: "never" }]],
});
