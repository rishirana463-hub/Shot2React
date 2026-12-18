import { expect, it } from "vitest";
import { summarize, markdown, type Result } from "../evals/report";

const first: Result = {
  id: "pricing",
  stage: "v2",
  compiled: true,
  rendered: true,
  ssim: 0.9,
  pixelSimilarity: 0.8,
  violations: 0,
  performance: 94,
  latencyMs: 1200,
};
const failure: Result = {
  id: "table",
  stage: "v2",
  compiled: false,
  rendered: false,
  error: "Failed",
  latencyMs: 200,
};

it("counts failures in rates and keeps measured zero, missing and median distinct", () => {
  expect(summarize([first, failure])).toMatchObject({
    count: 2,
    compiled: 1,
    rendered: 1,
    ssim: 0.9,
    violations: 0,
    performance: 94,
    medianMs: 700,
  });
  expect(summarize([failure]).ssim).toBeNull();
  expect(
    summarize([first, failure, { ...first, latencyMs: 300 }]).medianMs,
  ).toBe(300);
});

it("keeps baseline and candidate separate and identifies sample results", () => {
  const report = markdown("sample", [
    { ...first, stage: "v1" },
    first,
    failure,
  ]);
  expect(report).toMatch(/sample/i);
  expect(report).toContain("1/2");
  expect(report).toContain("1/1");
  expect(report).toContain("table");
  expect(report).toContain("Failed");
});
