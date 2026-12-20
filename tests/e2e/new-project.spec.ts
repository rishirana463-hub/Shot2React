import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("New Project cards and samples fit both themes", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const register = await page.request.post("/api/auth/register", {
    data: {
      name: "Alex Rivera",
      email: "frames@example.test",
      password: "browser-test-password",
    },
  });
  expect(register.status()).toBe(201);
  await page.goto("/app/new");
  await page.getByRole("heading", { name: "Load your frames." }).waitFor();
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByLabel("Use dark theme").click();
    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((img) => img.decode()));
      });
      const layout = await page.locator(".intake-card").evaluateAll((cards) =>
        cards.map((card) => {
          const style = getComputedStyle(card);
          const bounds = card.getBoundingClientRect();
          return {
            top: bounds.top,
            bottom: bounds.bottom,
            padding: style.padding,
            border: style.border,
            radius: style.borderRadius,
            overflow: card.scrollWidth - card.clientWidth,
          };
        }),
      );
      expect(layout).toHaveLength(3);
      for (const card of layout) {
        expect(card.padding).toBe("24px");
        expect(card.border).toBe(layout[0].border);
        expect(card.border).toMatch(/^1px solid/);
        expect(card.radius).toBe("16px");
        expect(card.overflow).toBeLessThanOrEqual(1);
      }
      if (width >= 820) {
        expect(layout[0].top).toBe(layout[1].top);
        expect(layout[0].bottom).toBe(layout[1].bottom);
        const headers = await page
          .locator(".card-heading")
          .evaluateAll((nodes) =>
            nodes.map((node) => {
              const { y, height } = node.getBoundingClientRect();
              return { y, height };
            }),
          );
        expect(headers).toHaveLength(2);
        expect(headers[0]).toEqual(headers[1]);
      }
      expect(layout[2].top - layout[1].bottom).toBeCloseTo(24);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const preview = await page.locator(".sample-thumbnail img").boundingBox();
      expect(preview!.width).toBeGreaterThanOrEqual(width === 390 ? 290 : 320);
      expect(preview!.width / preview!.height).toBeCloseTo(1100 / 800, 2);
      if (process.env.CAPTURE_INTAKE === "after")
        await page.screenshot({
          path: "docs/ui/new-project-after-" + theme + "-" + width + ".png",
          fullPage: true,
          animations: "disabled",
        });
    }
    const { violations } = await new AxeBuilder({ page })
      .include(".upload-layout")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      theme,
    ).toEqual([]);
  }
  const create = page.getByRole("button", {
    name: "Create project",
    exact: true,
  });
  await expect(create).toBeDisabled();
  const accent = await page
    .locator(".number-chip")
    .first()
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect(create).not.toHaveCSS("background-color", accent);
  const jsx = page.getByRole("radio", { name: "React · JSX" });
  await expect(jsx).toBeChecked();
  await jsx.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "React · TSX" })).toBeChecked();
  await expect(page.locator(".segmented label:has(:checked)")).toHaveCSS(
    "outline-style",
    "solid",
  );
  await page
    .getByRole("button", { name: "Use form and field sample screenshot" })
    .click();
  await expect(page.getByLabel("Remove form-and-field.png")).toBeVisible();
  await expect(create).toBeEnabled();
  await expect(create).toHaveCSS("background-color", accent);
  await create.hover();
  await expect(create).not.toHaveCSS("background-color", accent);
  const image = page.getByAltText("Your uploaded screenshot");
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1100);
  await page.getByText("Dashboard", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Dashboard" })).toBeChecked();
  await expect(page.locator(".sample-thumbnail img")).toHaveAttribute(
    "src",
    "/samples/dashboard-metrics.png",
  );
  const useSample = page.getByRole("button", {
    name: "Use sample screenshot",
    exact: true,
  });
  await useSample.click();
  await expect(page.getByLabel("Remove dashboard-metrics.png")).toBeVisible();
  await page.getByLabel("Remove form-and-field.png").click();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1280);
  await page
    .getByLabel("Screenshot file")
    .setInputFiles(
      ["mobile-shop", "mobile-profile", "hero-saas"].map(
        (name) => "eval/screenshots/" + name + ".png",
      ),
    );
  await expect(useSample).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Use Pulse analytics sample screenshot" }),
  ).toBeDisabled();
  await expect(create).toBeEnabled();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await create.click();
  await expect(page).toHaveURL(/\/app\/p\//);
  await expect(page.getByLabel("Output format")).toHaveValue("tsx");
});
