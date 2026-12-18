import { chromium, type Browser } from "playwright";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it } from "vitest";
import { score } from "../evals/score";

const viewport = { width: 320, height: 200 };
const typed = `const style: string = "bg-black h-screen";
  export default () => <main className={style} />`;
let browser: Browser;
let original: Buffer;

beforeAll(async () => {
  original = await sharp({
    create: { ...viewport, channels: 3, background: "black" },
  })
    .png()
    .toBuffer();
  browser = await chromium.launch({ chromiumSandbox: true });
});
afterAll(async () => {
  await browser?.close();
}, 30_000);

it("scores an exact TSX match and returns the preview and viewport PNG", async () => {
  const result = await score(browser, original, typed, viewport, true);
  expect(result).toMatchObject({
    compiled: true,
    rendered: true,
    violations: 0,
    ssim: 1,
    pixelSimilarity: 1,
  });
  expect(result.error).toBeUndefined();
  expect(result.html).toContain("Content-Security-Policy");
  expect(await sharp(result.screenshot).metadata()).toMatchObject({
    ...viewport,
    format: "png",
  });
  expect(browser.contexts()).toHaveLength(0);
}, 15_000);

it("measures changed JSX pixels and flags an unnamed button", async () => {
  const code =
    'export default () => <main><button className="w-8 h-8" /></main>';
  const result = await score(browser, original, code, viewport, false);
  expect(result).toMatchObject({
    compiled: true,
    rendered: true,
    violations: 1,
  });
  expect(result.pixelSimilarity).toBe(0);
  expect(result.ssim).toBeLessThan(0.001);
}, 15_000);

it("fails the JSX compile check for TypeScript even though the preview accepts TSX", async () => {
  const result = await score(browser, original, typed, viewport, false);
  expect(result).toMatchObject({
    compiled: false,
    rendered: false,
    error: expect.any(String),
  });
  expect(result.violations).toBeUndefined();
  expect(result.ssim).toBeUndefined();
});

it.each([
  'console.error("generated content")',
  'queueMicrotask(() => { throw Error("generated content") })',
])(
  "keeps compilation and render status distinct for %s",
  async (failure) => {
    const code = `${failure}; export default () => <main>Mounted</main>`;
    const result = await score(browser, original, code, viewport, false);
    expect(result).toMatchObject({
      compiled: true,
      rendered: false,
      error: expect.any(String),
    });
    expect(result.error).not.toContain("generated content");
    expect(browser.contexts()).toHaveLength(0);
  },
  15_000,
);

it("keeps the render and accessibility result if the reference image is corrupt", async () => {
  const result = await score(
    browser,
    Buffer.from("bad image"),
    typed,
    viewport,
    true,
  );
  expect(result).toMatchObject({
    compiled: true,
    rendered: true,
    violations: 0,
    error: expect.any(String),
  });
  expect(result.ssim).toBeUndefined();
  expect(result.pixelSimilarity).toBeUndefined();
  expect(Buffer.isBuffer(result.screenshot)).toBe(true);
}, 15_000);
