// Explicit live check, kept out of local and CI test discovery. Creates and
// deletes a disposable account. One successful generation uses provider quota.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const origin = process.env.WEB_ORIGIN;
if (
  !origin ||
  !origin.startsWith("https://") ||
  new URL(origin).origin !== origin
)
  throw new Error(
    "Set WEB_ORIGIN to the production HTTPS origin before running a live smoke test.",
  );

const browser = await chromium.launch({ chromiumSandbox: true });
try {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  const api = context.request;
  const options = { maxRedirects: 0, headers: { Origin: origin } };
  for (const route of ["/api/health", "/api/ready"]) {
    const response = await api.get(route, options);
    expect(response.status()).toBe(200);
    expect((await response.json()).ok).toBe(true);
  }
  const conf = await api.get("/api/config", options);
  expect((await conf.json()).provider).toBe("gemini");
  expect((await api.get("/api/me", options)).status()).toBe(401);
  const registration = await api.post("/api/auth/register", {
    ...options,
    data: {
      name: "Release smoke test",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  expect(registration.status()).toBe(201);
  try {
    const cookie = (await context.cookies(origin)).find(
      (c) => c.name === "s2r.sid",
    );
    if (!cookie?.httpOnly || !cookie.secure || cookie.sameSite !== "Lax")
      throw new Error("Unexpected session cookie settings.");
    await page.goto("/app/new");
    await page
      .getByLabel("Screenshot file")
      .setInputFiles(path.resolve("eval/screenshots/mobile-shop.png"));
    await page
      .getByRole("button", { name: "Create project", exact: true })
      .click();
    await page.waitForURL("**/app/p/*");
    const id = new URL(page.url()).pathname.split("/").at(-1);
    const result = page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/projects/" + id + "/generations" &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Generate", exact: true }).click();
    const stream = await result;
    expect(stream.status()).toBe(200);
    expect(stream.headers()["content-type"]).toContain("text/event-stream");
    await expect(page.locator(".version-item")).toHaveCount(1, {
      timeout: 260000,
    });
    const project = await (
      await api.get("/api/projects/" + id, options)
    ).json();
    const version = project.versions[0];
    expect(version.status).toBe("succeeded");
    expect(version.model).not.toBe("sample-provider");
    expect(
      version.files[version.options.typescript ? "App.tsx" : "App.jsx"],
    ).toMatch(/export default/);
    expect(version.prompt_tokens).toBeGreaterThan(0);
    const frame = page.frameLocator(".sp-preview iframe");
    await expect(frame.locator("#root > *").first()).toBeVisible({
      timeout: 60000,
    });
    await expect(page.locator(".sp-preview .sp-overlay")).toBeHidden();
    console.log("Hosted Gemini generation, persistence and preview passed.");
  } finally {
    const deleted = await api.delete("/api/me", {
      ...options,
      data: { confirmation: "DELETE" },
    });
    expect(
      deleted.status(),
      "Disposable account deletion failed. Review the release smoke account in the host database.",
    ).toBe(200);
    expect((await api.get("/api/me", options)).status()).toBe(401);
    console.log("Disposable account deleted.");
  }
} finally {
  await browser.close();
}
