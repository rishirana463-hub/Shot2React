import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  "",
  "http://studio.onrender.com",
  "https://user@studio.onrender.com",
  "https://studio.onrender.com/path",
  "https://studio.onrender.com.other.test",
])("rejects an unsafe or absent API destination %s", async (origin) => {
  vi.stubEnv("RENDER_API_ORIGIN", origin);
  await expect(import("../apps/web/vercel")).rejects.toThrow(
    "RENDER_API_ORIGIN",
  );
});

it("keeps the API ahead of the SPA fallback and protects private content", async () => {
  vi.stubEnv("RENDER_API_ORIGIN", "https://studio.onrender.com");
  const { config } = await import("../apps/web/vercel");
  expect(config.rewrites[0]).toEqual({
    source: "/api/:path*",
    destination: "https://studio.onrender.com/api/:path*",
  });
  expect(config.rewrites[1].destination).toBe("/index.html");
  expect(config.headers[0].headers).toContainEqual({
    key: "Content-Security-Policy",
    value: expect.stringContaining("frame-src https://*.codesandbox.io"),
  });
  expect(config.headers[1].headers).toContainEqual({
    key: "Cache-Control",
    value: "no-store",
  });
});

it("keeps the explicitly selected static demo independent from the live API", async () => {
  vi.stubEnv("VITE_SHOWCASE_ONLY", "1");
  vi.stubEnv("RENDER_API_ORIGIN", "");
  const { config } = await import("../apps/web/vercel");
  expect(config.rewrites).toEqual([
    { source: "/((?!api/).*)", destination: "/index.html" },
  ]);
  expect(
    config.headers[0].headers.some(
      (header) => header.key === "Content-Security-Policy",
    ),
  ).toBe(true);
});
