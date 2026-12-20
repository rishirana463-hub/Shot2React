import { test, expect } from "@playwright/test";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";

test("a mobile creator uploads two states, names a version, compares and undoes on desktop", async ({
  page,
}, info) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (
      response.url().startsWith("http://127.0.0.1:5183/api/") &&
      response.status() >= 400 &&
      !response.url().endsWith("/api/me")
    )
      failures.push(
        String(response.status()) + " " + new URL(response.url()).pathname,
      );
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
  const register = await page.request.post("/api/auth/register", {
    data: {
      name: "Mobile creator",
      email: "mobile-" + Date.now() + "@example.test",
      password: "browser-test-password",
    },
  });
  expect(register.status()).toBe(201);
  await page.goto("/app");
  await expect(
    page.getByRole("link", { name: /New project/ }).first(),
  ).toBeAttached();
  await page.getByLabel("Sort projects").selectOption("name");
  await page.getByLabel("Use dark theme").click();
  await page.reload();
  await expect(page.getByLabel("Use light theme")).toBeVisible();
  await page.getByLabel("Use light theme").click();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search commands").fill("new");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/new/);
  await page
    .getByLabel("Screenshot file")
    .setInputFiles(
      ["mobile-shop", "mobile-profile"].map((id) =>
        path.resolve("eval/screenshots/" + id + ".png"),
      ),
    );
  await expect(page.getByLabel("Remove mobile-shop.png")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("mobile-upload.png"),
    fullPage: true,
  });
  const fits = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(page.viewportSize()!.width);
  await fits();
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await page.getByLabel("Reference screenshot").selectOption("1");
  await expect(page.getByAltText("Reference screenshot 2")).toBeVisible();
  const diagnostic = "App.tsx:3:9 TS2304: Cannot find name 'Title'.";
  await page.route(
    "**/api/projects/*/generations",
    (route) =>
      route.fulfill({
        contentType: "text/event-stream",
        body:
          "event: error\ndata: " +
          JSON.stringify({
            code: "GENERATION_INVALID_CODE",
            message: "Preview checks failed. No credit used.",
            details: diagnostic,
          }) +
          "\n\n",
      }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const summary = page.getByText("Preview check details");
  await expect(summary).toBeVisible();
  await expect(page.getByText(diagnostic)).toBeHidden();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(diagnostic)).toBeVisible();
  await fits();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByText(diagnostic)).toBeVisible();
  await fits();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".version-item")).toHaveCount(1, {
    timeout: 15000,
  });
  await expect(summary).toHaveCount(0);
  await page.getByRole("button", { name: "Name version" }).click();
  await page.getByLabel("Version name").fill("Shop");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.locator(".version-item")).toContainText("Shop");
  await expect(page.locator(".toast")).toHaveCSS("position", "fixed");
  await expect(page.locator(".preview-device")).toHaveCSS("width", "375px");
  const preview = page.frameLocator(".sp-preview iframe");
  await expect(
    preview.getByRole("heading", { name: /Good things/ }),
  ).toBeVisible({
    timeout: 60000,
  });
  await expect(preview.getByRole("main")).toHaveCSS(
    "background-color",
    "rgb(244, 243, 235)",
  );
  // The iframe's DOM can be ready while Sandpack's white loading overlay is still painted.
  await expect(page.locator(".sp-preview .sp-overlay")).toBeHidden();
  await expect
    .poll(async () => {
      const shot = await page.locator(".sp-preview iframe").screenshot();
      const pixels = await sharp(shot).greyscale().raw().toBuffer();
      return pixels.filter((value) => value < 120).length;
    })
    .toBeGreaterThan(1000);
  await page.screenshot({
    path: info.outputPath("mobile-workspace.png"),
    fullPage: true,
  });
  await fits();
  await page.setViewportSize({ width: 1440, height: 940 });
  await expect(page.getByRole("separator")).toHaveCount(2);
  const divider = page.getByRole("separator").last();
  const initial = Number(await divider.getAttribute("aria-valuenow"));
  await divider.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", String(initial - 20));
  await expect(page.getByLabel("Component source code")).toBeVisible();
  await expect(page.locator(".preview-device")).toBeVisible();
  await page.getByRole("button", { name: "Dark mode", exact: true }).click();
  await page.getByRole("button", { name: "Refine", exact: true }).click();
  await expect(page.locator(".version-item")).toHaveCount(2, {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.locator(".sp-preview iframe")).toHaveCount(2, {
    timeout: 15000,
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".version-item")).toHaveCount(3);
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.screenshot({ path: info.outputPath("desktop-studio.png") });
  await fits();
  await page.getByRole("button", { name: /Export project/ }).click();
  await expect(dialog).toContainText("Next.js");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
  expect(failures).toEqual([]);
});

test("demo supports reduced motion and keyboard control", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Scan sample" }).press("Enter");
  await page.getByRole("button", { name: "Play record" }).press("Enter");
  await expect(
    page.getByRole("button", { name: "Pause record" }),
  ).toBeVisible();
  const slider = page.getByLabel("Compare screenshot and source");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await page.getByLabel("Use dark theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("dragging a sample starts a pausable scan and produces a playable record", async ({
  page,
}) => {
  await page.goto("/");
  const hero = page.locator(".lead");
  await hero.locator(".grab-file").dragTo(hero.locator(".bed"));
  await hero.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(hero.locator(".sweep")).toHaveCSS(
    "animation-play-state",
    "paused",
  );
  await hero.getByRole("button", { name: "Resume" }).press("Enter");
  await expect(hero.getByRole("button", { name: "Play record" })).toBeVisible({
    timeout: 8000,
  });
  await hero.getByRole("button", { name: "Components" }).click();
  await expect(hero.getByText("Stereo.jsx")).toBeVisible();
});
