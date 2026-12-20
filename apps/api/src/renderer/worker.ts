import { chromium, type Browser } from "playwright";
import { buildPreview, renderPreview, PreviewRuntimeError } from "./browser.js";

type Request = { code: string; width: number; height: number };

let browser: Browser | undefined;
process.once("disconnect", () => void browser?.close());

process.once("message", async ({ code, width, height }: Request) => {
  let invalidCode = true;
  let error = "Unable to build the generated preview.";
  try {
    const html = await buildPreview(code);
    if (!process.connected) return;
    invalidCode = false;
    error = "Unable to start sandboxed Chromium for visual comparison.";
    browser = await chromium.launch({
      chromiumSandbox: true,
      timeout: 7000,
      args: [
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--js-flags=--max-old-space-size=128",
      ],
    });
    if (!process.connected) return;
    invalidCode = true;
    error = "Generated preview did not mount an element within 5 seconds.";
    const page = await renderPreview(browser, html, { width, height });
    const layout = await page.evaluate(() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      overflowY: Math.max(
        0,
        document.documentElement.scrollHeight - innerHeight,
      ),
    }));
    const screenshot = await page.screenshot({ animations: "disabled" });
    if (process.connected) process.send?.({ screenshot, layout });
  } catch (cause) {
    if (cause instanceof PreviewRuntimeError) error = cause.message;
    if (process.connected) process.send?.({ error, invalidCode });
  } finally {
    await browser?.close();
    if (process.connected) process.disconnect();
  }
});
