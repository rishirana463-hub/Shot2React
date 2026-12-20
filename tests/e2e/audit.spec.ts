import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("responsive studio, dark theme and editor dialogs", async ({
  page: p,
}) => {
  const errors: string[] = [];
  test.setTimeout(200000);
  const check = async (name: string) => {
    const violations = (
      await new AxeBuilder({ page: p })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations;
    expect(
      violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      name,
    ).toEqual([]);
  };
  p.on("pageerror", (e) => errors.push(e.message));
  const snap = async (name: string) => {
    for (const width of [1440, 820, 390]) {
      await p.setViewportSize({ width, height: width === 390 ? 844 : 960 });
      await p.waitForTimeout(550);
      if (
        (await p.evaluate(() => document.documentElement.scrollWidth)) > width
      )
        throw new Error("overflow " + name + width);
      if (process.env.CAPTURE_UI === "1")
        await p.screenshot({
          path: "docs/ui/" + name + "-after-" + width + ".png",
          animations: "disabled",
          fullPage: !(await p.locator("dialog[open]").count()),
        });
    }
  };
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.goto("/");
  await p.locator("h1").first().waitFor();
  await snap("landing");
  await p.goto("/login");
  await p.locator("input[type=email]").waitFor();
  await snap("login");
  await p.request.post("/api/auth/register", {
    data: {
      name: "Alex Rivera",
      email: "studio@example.test",
      password: "browser-test-password",
    },
  });
  await p.goto("/app");
  await p
    .getByRole("heading", { name: "Make room for your next idea." })
    .waitFor();
  await snap("empty");
  await p.goto("/app/new");
  await p
    .getByLabel("Screenshot file")
    .setInputFiles("eval/screenshots/hero-editorial.png");
  const btn = (name: RegExp) => p.getByRole("button", { name }).first();
  await btn(/^Create project$/).click();
  await btn(/^Generate$/).click();
  await expect(p.locator(".version-item")).toHaveCount(1);
  await btn(/^Dark mode$/).click();
  await btn(/^Refine$/).click();
  await expect(p.locator(".version-item")).toHaveCount(2);
  await p.setViewportSize({ width: 1440, height: 960 });
  const waitForPreview = async (selector: string) => {
    const frame = p.locator(selector).first();
    await expect(
      frame.contentFrame().getByRole("heading", { name: /Good things/ }),
    ).toBeVisible({ timeout: 60000 });
  };
  await waitForPreview(".preview-device iframe");
  await p.getByLabel("Show live thumbnails").click();
  await waitForPreview(".mini-frame iframe");
  await expect(p.locator(".mini-frame iframe")).toHaveCount(2);
  await p.waitForTimeout(750);
  await snap("workspace");
  await p.getByLabel("Hide live thumbnails").click();
  await p.getByLabel("Use dark theme").click();
  await snap("night");
  await check("mobile-dark");
  await p.getByLabel("Use light theme").click();
  await btn(/^Compare$/).click();
  await snap("compare");
  await p.keyboard.press("Escape");
  await btn(/^Export/).click();
  await snap("export");
  await p.keyboard.press("Escape");
  const project = p.url();
  await p.goto("/app");
  await p.getByRole("heading", { name: "hero editorial" }).waitFor();
  await snap("library");
  await p.getByLabel("Use dark theme").click();
  for (const path of [
    "/app",
    "/app/new",
    "/settings",
    "/",
    "/login",
    project,
  ]) {
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.goto(path);
    await p.waitForTimeout(750);
    await check(path);
  }
  await p.getByLabel("Use light theme").click();
  // Only the provider-gated dialogs need a Gemini configuration and extracted tokens.
  await p.route("**/api/config", (route) =>
    route.fulfill({
      json: { provider: "gemini", hasApiKey: true, dailyLimit: 10 },
    }),
  );
  await p.route(
    "**/api/projects/" + project.split("/").at(-1),
    async (route) => {
      const data = await (await route.fetch()).json();
      for (const v of data.versions)
        v.analysis = {
          colors: ["#285b4a", "#a3c7a8", "#f8e99c"],
          fonts: ["Georgia", "DM Sans"],
        };
      await route.fulfill({ json: data });
    },
  );
  await p.reload();
  await btn(/^Select region$/).click();
  const handle = p.locator('[data-handle="nw"]');
  const corner = await handle.boundingBox();
  if (!corner) throw Error("No resize handle");
  await p.mouse.move(corner.x + 12, corner.y + 12);
  await p.mouse.down();
  await p.mouse.move(corner.x - 40, corner.y - 35, { steps: 6 });
  await p.mouse.up();
  expect(Number(await p.getByLabel("Width (%)").inputValue())).toBeGreaterThan(
    50,
  );
  await p.getByLabel("Region prompt").fill("Give these cards rounded corners");
  await snap("region");
  await check("region");
  await p.keyboard.press("Escape");
  await btn(/^Design tokens$/).click();
  await snap("tokens");
  await check("tokens");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k");
  await snap("commands");
  await p.keyboard.press("Escape");
  expect(errors).toEqual([]);
});
