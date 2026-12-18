import { chromium, type Browser } from "playwright";
import { buildPreview, renderPreview } from "./browser.js";

type Request = { code: string; width: number; height: number };

let browser: Browser | undefined;
process.once("disconnect", () => void browser?.close());

process.once("message", async ({ code, width, height }: Request) => {
  let error = "Unable to build the generated preview.";
  try {
    const html = await buildPreview(code);
    if (!process.connected) return;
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
    error = "Generated preview crashed or did not render in time.";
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
  } catch {
    // Never forward arbitrary page errors, console output or host paths.
    if (process.connected) process.send?.({ error });
  } finally {
    await browser?.close();
    if (process.connected) process.disconnect();
  }
});
