import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import sharp from "sharp";
import cases from "../eval/cases.json" with { type: "json" };
import { validateCode } from "../apps/api/src/validator";
import { markdown, summarize, type Result, type Stage } from "./report";
import { score } from "./score";

const { values } = parseArgs({
  options: {
    provider: { type: "string", default: "gemini" },
    prompt: { type: "string", default: "v2" },
    compare: { type: "boolean" },
    fast: { type: "boolean" },
    smoke: { type: "boolean" },
    "skip-lighthouse": { type: "boolean" },
    case: { type: "string" },
  },
});
if (
  !["v1", "v2"].includes(values.prompt!) ||
  !["fake", "gemini"].includes(values.provider!)
)
  throw new Error("Use --prompt v1 or v2 and --provider gemini or fake.");
const sample = values.provider === "fake" || !!values.smoke;
if (sample && values.compare)
  throw Error("A paired comparison requires real Gemini credentials.");
if (sample) process.env.LLM_API_KEY = "";
process.env.LLM_PROVIDER = sample ? "fake" : "gemini";
const { config, estimatedCost } = await import("../apps/api/src/config");
const { generate, generateBaseline } = await import("../apps/api/src/llm");
const model = sample ? "sample" : config.LLM_MODEL;
const selected = values.case
  ? cases.filter((c) => c.id === values.case)
  : values.smoke
    ? cases.slice(0, 2)
    : cases;
if (!selected.length) throw new Error("Unknown case ID.");
const directory = path.resolve(
  "eval/results",
  new Date().toISOString().replace(/[:.]/g, "-"),
);
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ chromiumSandbox: true });
const results: Result[] = [];
type Draft = {
  code: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
};
const lighthouse = !values.smoke && !values["skip-lighthouse"];
async function evaluate(
  c: (typeof cases)[number],
  original: Buffer,
  baseline: boolean,
) {
  const image = await sharp(original).rotate().webp({ quality: 88 }).toBuffer();
  const stages: Stage[] = baseline
    ? ["v1"]
    : values.compare
      ? ["generated", "reviewed", "v2"]
      : ["v2"];
  const drafts = new Map<Stage, Draft>();
  const start = performance.now();
  let promptTokens: number | undefined, completionTokens: number | undefined;
  const snapshot = (stage: Stage, code: string) =>
    drafts.set(stage, {
      code,
      latencyMs: Math.round(performance.now() - start),
      promptTokens,
      completionTokens,
    });
  let error = "Generation failed";
  try {
    let code = "";
    const provider = baseline ? generateBaseline : generate;
    for await (const event of provider({
      image,
      instruction: "Recreate the screenshot.",
      options: {
        typescript: false,
        responsive: true,
        fidelity: values.fast ? "fast" : "high",
      },
      signal: AbortSignal.timeout(240000),
      onDraft: snapshot,
    })) {
      if (event.type === "delta") code += event.text;
      if (event.type === "usage") ({ promptTokens, completionTokens } = event);
    }
    error = "Source validation failed";
    snapshot(baseline ? "v1" : "v2", validateCode(code));
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError")
      error = "Generation timed out";
    if (
      cause &&
      typeof cause === "object" &&
      "status" in cause &&
      typeof cause.status === "number"
    )
      error = "Provider HTTP " + cause.status;
  }
  const elapsed = Math.round(performance.now() - start);
  const viewport = { width: c.width, height: c.height };
  for (const stage of stages) {
    const draft = drafts.get(stage);
    const row: Result = {
      id: c.id,
      stage,
      compiled: false,
      rendered: false,
      latencyMs: draft?.latencyMs ?? elapsed,
    };
    results.push(row);
    if (!draft) {
      row.error = error;
      continue;
    }
    row.promptTokens = draft.promptTokens;
    row.completionTokens = draft.completionTokens;
    if (row.promptTokens != null && row.completionTokens != null)
      row.estimatedUsd = estimatedCost(row.promptTokens, row.completionTokens);
    const output = path.join(directory, c.id + "-" + stage);
    await writeFile(output + ".jsx", draft.code);
    const { html, screenshot, ...metrics } = await score(
      browser,
      original,
      draft.code,
      viewport,
      false,
    );
    Object.assign(row, metrics);
    if (screenshot) await writeFile(output + ".png", screenshot);
    if (lighthouse && row.rendered && html) {
      try {
        const { performanceScore } = await import("./lighthouse");
        row.performance = await performanceScore(html, viewport);
      } catch {
        row.error = [row.error, "Lighthouse failed"].filter(Boolean).join(", ");
      }
    }
  }
}
try {
  for (const c of selected) {
    const original = await readFile(path.resolve("eval", c.screenshot));
    if (values.compare || values.prompt === "v1")
      await evaluate(c, original, true);
    if (values.compare || values.prompt === "v2")
      await evaluate(c, original, false);
    console.error(c.id, results.at(-1)?.error ?? "scored");
    await writeFile(
      path.join(directory, "report.json"),
      JSON.stringify({ model, sample, lighthouse, results }, null, 2),
    );
  }
} finally {
  await browser.close();
}
const report = markdown(model, results);
await writeFile(path.join(directory, "report.md"), report);
console.log(report);
console.error("Report directory", directory);
for (const stage of new Set(results.map((r) => r.stage))) {
  const stats = summarize(results.filter((r) => r.stage === stage));
  if (stats.compiled / stats.count < 0.9 || stats.rendered / stats.count < 0.9)
    process.exitCode = 1;
}
if (
  results.some(
    (r) =>
      r.rendered &&
      (r.violations == null ||
        r.ssim == null ||
        (lighthouse && r.performance == null)),
  )
)
  process.exitCode = 1;
