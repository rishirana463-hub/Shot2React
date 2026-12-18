export type Stage = "v1" | "generated" | "reviewed" | "v2";
export type Result = {
  id: string;
  stage: Stage;
  compiled: boolean;
  rendered: boolean;
  latencyMs: number;
  ssim?: number;
  pixelSimilarity?: number;
  violations?: number;
  performance?: number;
  error?: string;
  promptTokens?: number;
  completionTokens?: number;
  estimatedUsd?: number | null;
};

export function summarize(rows: Result[]) {
  const times = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  const mean = (
    key: "ssim" | "pixelSimilarity" | "violations" | "performance",
  ) => {
    const values = rows.map((r) => r[key]).filter((v) => v !== undefined);
    return values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null;
  };
  return {
    count: rows.length,
    compiled: rows.filter((r) => r.compiled).length,
    rendered: rows.filter((r) => r.rendered).length,
    ssim: mean("ssim"),
    pixelSimilarity: mean("pixelSimilarity"),
    violations: mean("violations"),
    performance: mean("performance"),
    medianMs: times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2,
  };
}

export function markdown(model: string, rows: Result[]) {
  const output = [
    "# Shot2React evaluation",
    "",
    model === "sample"
      ? "**Sample smoke test.** A preset component exercises the scorer. These measurements cannot establish Gemini quality."
      : "Model — " + model,
    "",
    "All requested cases count toward success rates. Means use measured cases only. A dash indicates a missing measurement.",
    "",
    "| Stage | Compiled | Rendered | SSIM | Pixel similarity | Axe violations | Lighthouse performance | Median ms |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  const fmt = (value: number | null | undefined) =>
    value == null ? "—" : String(+value.toFixed(4));
  for (const stage of new Set(rows.map((r) => r.stage))) {
    const s = summarize(rows.filter((r) => r.stage === stage));
    output.push(
      `| ${stage} | ${s.compiled}/${s.count} | ${s.rendered}/${s.count} | ${fmt(s.ssim)} | ${fmt(s.pixelSimilarity)} | ${fmt(s.violations)} | ${fmt(s.performance)} | ${s.medianMs} |`,
    );
  }
  output.push(
    "",
    "| Case | Stage | Compiled | Rendered | SSIM | Pixels | Axe | Lighthouse | ms | Error |",
    "| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |",
  );
  for (const r of rows)
    output.push(
      `| ${r.id} | ${r.stage} | ${r.compiled} | ${r.rendered} | ${fmt(r.ssim)} | ${fmt(r.pixelSimilarity)} | ${fmt(r.violations)} | ${fmt(r.performance)} | ${r.latencyMs} | ${r.error?.replace(/[|\\\r\n]/g, " ") ?? ""} |`,
    );
  return output.join("\n") + "\n";
}
