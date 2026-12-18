import AxeBuilder from "@axe-core/playwright";
import { transform } from "esbuild";
import type { Browser, Page } from "playwright";
import { buildPreview, renderPreview } from "../apps/api/src/renderer/browser";
import { compareVisual } from "../apps/api/src/renderer/compare";

type Score = {
  compiled: boolean;
  rendered: boolean;
  ssim?: number;
  pixelSimilarity?: number;
  violations?: number;
  html?: string;
  screenshot?: Buffer;
  error?: string;
};

export async function score(
  browser: Browser,
  original: Buffer,
  code: string,
  viewport: { width: number; height: number },
  typescript: boolean,
): Promise<Score> {
  const result: Score = { compiled: false, rendered: false };
  try {
    // The production preview accepts TSX for both modes. Check the requested
    // file type independently before considering the bundle a compile pass.
    await transform(code, {
      loader: typescript ? "tsx" : "jsx",
      jsx: "automatic",
    });
    result.html = await buildPreview(code);
    result.compiled = true;
  } catch {
    return { ...result, error: "Component failed to compile." };
  }

  let page: Page | undefined;
  try {
    page = await renderPreview(browser, result.html, viewport);
    const layout = await page.evaluate(() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      overflowY: Math.max(
        0,
        document.documentElement.scrollHeight - innerHeight,
      ),
    }));
    result.screenshot = await page.screenshot({ animations: "disabled" });
    // Include errors from before renderPreview returned, as well as errors
    // during capture. Never copy generated console output into a report.
    const errors = await page.pageErrors();
    const messages = await page.consoleMessages();
    if (errors.length || messages.some((message) => message.type() === "error"))
      return { ...result, error: "Preview raised a page or console error." };
    result.rendered = true;

    const [visual, audit] = await Promise.allSettled([
      compareVisual(original, result.screenshot, layout),
      new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze(),
    ]);
    if (visual.status === "fulfilled") {
      result.ssim = visual.value.ssim;
      result.pixelSimilarity = visual.value.pixelSimilarity;
    } else result.error = "Visual comparison failed.";
    if (audit.status === "fulfilled")
      result.violations = audit.value.violations.length;
    else
      result.error = [result.error, "Accessibility check failed."]
        .filter(Boolean)
        .join(" ");
  } catch {
    result.error = "Preview failed to render or capture.";
  } finally {
    await page?.context().close();
  }
  return result;
}
