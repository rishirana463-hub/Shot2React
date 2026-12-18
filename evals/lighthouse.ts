import { chromium } from "playwright";
import lighthouse, { desktopConfig } from "lighthouse";
import puppeteer from "puppeteer-core";
import { previewHeaders } from "../apps/api/src/renderer/browser";

export async function performanceScore(
  html: string,
  viewport: { width: number; height: number },
): Promise<number> {
  const browser = await puppeteer.launch({
    executablePath: chromium.executablePath(),
    pipe: true,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--js-flags=--max-old-space-size=128",
    ],
  });
  try {
    const page = await browser.newPage();
    // Fulfill the main document in memory. No HTTP or debugging port is exposed.
    const url = "https://preview.invalid/";
    await page.setRequestInterception(true);
    let served = false;
    page.on("request", (request) => {
      if (served || request.url() !== url || !request.isNavigationRequest())
        return request.abort();
      served = true;
      return request.respond({
        contentType: "text/html; charset=utf-8",
        headers: previewHeaders,
        body: html,
      });
    });
    const mobile = viewport.width < 768;
    const result = await lighthouse(
      url,
      {
        logLevel: "silent",
        onlyCategories: ["performance"],
        screenEmulation: { ...viewport, mobile, deviceScaleFactor: 1 },
        maxWaitForFcp: 5000,
        maxWaitForLoad: 10000,
      },
      mobile ? undefined : desktopConfig,
      page,
    );
    const score = result?.lhr.categories.performance?.score;
    if (result?.lhr.runtimeError || score == null)
      throw new Error("Lighthouse could not score the preview.");
    return Math.round(score * 100);
  } finally {
    await browser.close();
  }
}
