import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";
import pixelmatch from "pixelmatch";
const { values } = parseArgs({
  options: {
    provider: { type: "string", default: "gemini" },
    prompt: { type: "string", default: "v1" },
  },
});
if (!["gemini", "fake"].includes(values.provider!))
  throw new Error("Supported providers: gemini, fake");
if (values.prompt !== "v1")
  throw new Error("Only checked-in prompt v1 is available.");
if (values.provider === "fake") process.env.LLM_API_KEY = "";
process.env.LLM_PROVIDER = values.provider!;
const { config } = await import("../apps/api/src/config");
const { generateBaseline: generate, systemPrompt } = await import("../apps/api/src/llm");
const { validateCode } = await import("../apps/api/src/validator");
const cases = JSON.parse(
  await readFile(new URL("./cases.json", import.meta.url), "utf8"),
);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const model = values.provider === "fake" ? "sample" : config.LLM_MODEL;
const output = path.resolve(
  "eval/results",
  `${stamp}-${values.prompt}-${model.replace(/[^\w-]/g, "-")}`,
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const results: any[] = [];
try {
  for (const c of cases) {
    const result: any = {
      id: c.id,
      compiled: false,
      renderedWithoutErrors: false,
      similarity: null,
      latencyMs: 0,
      promptTokens: null,
      completionTokens: null,
    };
    const start = performance.now();
    let context;
    try {
      const original = await readFile(path.resolve("eval", c.screenshot));
      const image = await sharp(original).webp().toBuffer();
      let raw = "";
      for await (const event of generate({
        image,
        instruction: "Recreate the screenshot.",
        options: { typescript: false, responsive: true },
        signal: AbortSignal.timeout(90000),
      })) {
        if (event.type === "delta") raw += event.text;
        else if (event.type === "usage") {
          result.promptTokens = event.promptTokens;
          result.completionTokens = event.completionTokens;
        }
      }
      result.latencyMs = Math.round(performance.now() - start);
      const code = validateCode(raw);
      await writeFile(path.join(output, `${c.id}.jsx`), code);
      const bundle = await build({
        stdin: {
          contents:
            "import React from 'react';import{createRoot}from'react-dom/client';import App from './App';createRoot(document.getElementById('root')).render(<App/>);",
          resolveDir: path.resolve("."),
          sourcefile: "entry.jsx",
          loader: "jsx",
        },
        bundle: true,
        write: false,
        platform: "browser",
        format: "iife",
        jsx: "automatic",
        logLevel: "silent",
        plugins: [
          {
            name: "component",
            setup(b) {
              b.onResolve({ filter: /^\.\/App$/ }, () => ({
                path: "App.tsx",
                namespace: "component",
              }));
              b.onLoad({ filter: /.*/, namespace: "component" }, () => ({
                contents: code,
                loader: "tsx",
                resolveDir: path.resolve("."),
              }));
            },
          },
        ],
      });
      result.compiled = true;
      context = await browser.newContext({
        viewport: { width: c.width, height: c.height },
        deviceScaleFactor: 1,
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === "http://eval.test") {
          if (url.pathname === "/app.js")
            return route.fulfill({
              contentType: "text/javascript",
              body: bundle.outputFiles[0].text,
            });
          return route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><html><head><script src="https://cdn.tailwindcss.com"></script></head><body style="margin:0"><div id="root"></div><script src="/app.js"></script></body></html>',
          });
        }
        if (url.hostname === "cdn.tailwindcss.com") return route.continue();
        return route.abort();
      });
      await page.goto("http://eval.test", {
        waitUntil: "networkidle",
        timeout: 20000,
      });
      await page.waitForFunction(
        () => document.getElementById("root")!.childElementCount > 0,
        {},
        { timeout: 10000 },
      );
      await page.waitForFunction(
        () => !!(window as any).tailwind,
        {},
        { timeout: 10000 },
      );
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const screenshot = await page.screenshot({
        path: path.join(output, `${c.id}.png`),
        timeout: 10000,
      });
      result.renderedWithoutErrors = errors.length === 0;
      result.consoleErrors = errors;
      const width = 320,
        height = Math.round((c.height * width) / c.width);
      const a = await sharp(original)
        .resize(width, height)
        .ensureAlpha()
        .raw()
        .toBuffer();
      const b = await sharp(screenshot)
        .resize(width, height)
        .ensureAlpha()
        .raw()
        .toBuffer();
      result.similarity =
        1 -
        pixelmatch(a, b, undefined, width, height, { threshold: 0.1 }) /
          (width * height);
    } catch (e) {
      result.error = (e as Error).message;
      if (!result.latencyMs)
        result.latencyMs = Math.round(performance.now() - start);
    } finally {
      await context?.close();
    }
    results.push(result);
    console.log(
      `${c.id}: compile=${result.compiled} render=${result.renderedWithoutErrors}`,
    );
  }
} finally {
  await browser.close();
}
const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
const similarities = results.map((r) => r.similarity).filter((v) => v !== null);
const usage = results.filter((r) => r.promptTokens !== null);
const report = {
  date: new Date().toISOString(),
  provider: values.provider,
  promptVersion: values.prompt,
  systemPrompt,
  model,
  sampleOnly: values.provider === "fake",
  count: results.length,
  compileRate: results.filter((r) => r.compiled).length / results.length,
  renderWithoutErrorsRate:
    results.filter((r) => r.renderedWithoutErrors).length / results.length,
  visualSimilarity: similarities.length
    ? similarities.reduce((a, b) => a + b, 0) / similarities.length
    : null,
  medianLatencyMs: (latencies[9] + latencies[10]) / 2,
  tokens: usage.length
    ? {
        prompt: usage.reduce((n, r) => n + r.promptTokens, 0),
        completion: usage.reduce((n, r) => n + r.completionTokens, 0),
      }
    : null,
  results,
};
await writeFile(output + ".json", JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    { ...report, results: undefined, systemPrompt: undefined },
    null,
    2,
  ),
);
console.log(`Report: ${output}.json`);
if (report.compileRate < 0.9) process.exitCode = 1;
