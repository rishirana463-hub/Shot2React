import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
test("core pages meet axe WCAG AA; project workflow, dialogs and sandbox origin", async ({
  page,
  browser,
}, info) => {
  const violations: any[] = [];
  async function audit(label: string) {
    await page.waitForTimeout(400);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    violations.push(
      ...result.violations.map((v) => ({
        page: label,
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    );
  }
  await page.goto("/");
  await audit("landing");
  await page.goto("/register");
  await audit("register");
  await page.getByLabel("Your name").fill("Browser Creator");
  await page.getByLabel("Email").fill(`browser-${Date.now()}@example.test`);
  await page
    .getByLabel("Password", { exact: true })
    .fill("browser-test-password");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.waitForURL("**/app");
  await audit("library");
  await page.goto("/app/new");
  await audit("upload");
  const dropzone = page.getByRole("button", {
    name: /Drop your inspiration here/,
  });
  await dropzone.focus();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (
    await chooser
  ).setFiles({
    name: "Browser fixture.png",
    mimeType: "image/png",
    buffer: image,
  });
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await page.waitForURL("**/app/p/*");
  const project = { id: page.url().split("/").at(-1)! };
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.locator(".version-item")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Mobile viewport" }),
  ).toBeVisible();
  await audit("workspace");
  await page.getByRole("button", { name: "Mobile viewport" }).click();
  await expect(page.locator(".preview-device")).toHaveCSS("width", "375px");
  await page.getByRole("button", { name: "Tablet viewport" }).click();
  await expect(page.locator(".preview-device")).toHaveCSS("width", "768px");
  await page.getByRole("button", { name: "Desktop viewport" }).click();
  await expect(page.locator(".preview-device")).toHaveCSS("width", "1280px");
  await page
    .getByRole("button", { name: "Dark preview background", exact: true })
    .click();
  await expect(page.locator(".preview-canvas")).toHaveClass(/dark/);
  await page
    .getByRole("button", { name: "Light preview background", exact: true })
    .click();
  const iframe = page.locator(".sp-preview iframe");
  await expect(iframe).toHaveAttribute("src", /^https:\/\/[^/]*codesandbox.io/);
  const frame = await (await iframe.elementHandle())!.contentFrame();
  await frame!.waitForLoadState("domcontentloaded");
  await expect(
    frame!.getByRole("heading", { name: /Good things/ }),
  ).toBeVisible({ timeout: 60000 });
  await audit("rendered workspace");
  const source = page.getByLabel("Component source code");
  await source.press("ArrowDown");
  const first = source.locator("[data-inspected]");
  await expect(first).toHaveCount(1);
  await expect(frame!.locator("[data-shot-active]")).toHaveAttribute(
    "data-shot-line",
    (await first.getAttribute("data-line"))!,
  );
  await source.press("Escape");
  await expect(frame!.locator("[data-shot-active]")).toHaveCount(0);
  const heading = frame!.locator("h1");
  await heading.hover({ position: { x: 4, y: 4 } });
  await expect(first).toHaveAttribute(
    "data-line",
    (await heading.getAttribute("data-shot-line"))!,
  );
  await page.getByRole("button", { name: /Export project/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.zip$/);
  await expect(page.locator(".paper-bit").first()).toBeAttached();
  await expect(page.locator(".paper-bit")).toHaveCount(0);

  await page.evaluate(() =>
    localStorage.setItem("s2r-isolation-probe", "private"),
  );
  const isolated = await frame!.evaluate(() => {
    let cookieBlocked = false,
      storageBlocked = false;
    try {
      void parent.document.cookie;
    } catch {
      cookieBlocked = true;
    }
    try {
      void parent.localStorage.getItem("s2r-isolation-probe");
    } catch {
      storageBlocked = true;
    }
    return { cookieBlocked, storageBlocked, origin: location.origin };
  });
  expect(isolated.cookieBlocked).toBe(true);
  expect(isolated.storageBlocked).toBe(true);
  expect(isolated.origin).not.toBe(new URL(page.url()).origin);
  expect(
    (await page.request.get(`/api/projects/${project.id}`)).ok(),
  ).toBeTruthy();
  const saved = await (
    await page.request.get(`/api/projects/${project.id}`)
  ).json();
  expect(saved.versions).toHaveLength(1);
  await page.request.post(`/api/projects/${project.id}/generations`, {
    data: {
      instruction: "Make it darker",
      baseVersionNo: 1,
      options: { typescript: true, responsive: false },
    },
  });
  await page.reload();
  await expect(page.locator(".version-item")).toHaveCount(2);
  await page.locator(".version-item").last().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".version-item").last()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByLabel("Compare", { exact: true }).selectOption("1");
  await page.getByLabel("With", { exact: true }).selectOption("2");
  await expect(page.locator(".diff-added")).toContainText("bg-stone-900");
  await audit("diff dialog");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).toBe(true);
  const share = await (
    await page.request.post(`/api/projects/${project.id}/shares`, {
      data: { versionNo: 1 },
    })
  ).json();
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(`http://127.0.0.1:5183/s/${share.token}`);
  await expect(
    guestPage.getByRole("heading", { name: "Browser fixture" }),
  ).toBeVisible();
  expect(
    (await guestPage.request.get("http://127.0.0.1:5183/api/me")).status(),
  ).toBe(401);
  await guest.close();
  await page.goto("/settings");
  await audit("settings");
  const trigger = page.getByRole("button", {
    name: "Delete account",
    exact: true,
  });
  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit("account dialog");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.goto(`/s/${share.token}`);
  await expect(page.getByText("AI-generated preview")).toBeVisible();
  await audit("shared");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await audit("report dialog");
  await page.keyboard.press("Escape");
  await page.request.delete(`/api/shares/${share.id}`, { data: {} });
  await page.reload();
  await expect(
    page.getByText("This link is no longer available"),
  ).toBeVisible();
  await info.attach("axe-results", {
    body: JSON.stringify(violations, null, 2),
    contentType: "application/json",
  });
  expect(violations).toEqual([]);
});
