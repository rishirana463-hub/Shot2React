import { expect, it } from "vitest";
import { generationSchema } from "@shot2react/shared";
import { resolveProvider, generationCost } from "../apps/api/src/config";
import { buildProjectZip } from "../apps/web/src/export-zip";

it("a configured key always selects Gemini, including old sample configurations", () => {
  expect(resolveProvider(undefined, "test")).toBe("gemini");
  expect(resolveProvider("fake", "test")).toBe("gemini");
  expect(resolveProvider(undefined, "")).toBe("fake");
  expect(() => resolveProvider("gemini", " ")).toThrow(/LLM_API_KEY/);
});

it("keeps the fidelity choice and rejects unsupported values", () => {
  expect(
    generationSchema.parse({ options: { fidelity: "high" } }).options,
  ).toEqual({ typescript: false, responsive: true, fidelity: "high" });
  expect(
    generationSchema.safeParse({ options: { fidelity: "unknown" } }).success,
  ).toBe(false);
});

it("accounts for both input and output tokens and preserves unknown cost", () => {
  expect(generationCost(1000, 2000, 0.3, 2.5)).toBeCloseTo(0.0053, 6);
  expect(generationCost(1000, 2000, undefined, undefined)).toBeNull();
});

it("exports separate source modules when present and old code otherwise", async () => {
  const version = {
    id: "one",
    version_no: 1,
    base_version_no: null,
    instruction: "",
    options: { typescript: true, responsive: true },
    code: "legacy source",
    created_at: "",
    status: "succeeded",
  };
  const files = {
    "App.tsx": "import './components/Card'",
    "components/Card.tsx": "export const Card = () => <article/>",
  };
  const zip = await buildProjectZip({ ...version, files }, "Design");
  expect(await zip.file("src/components/Card.tsx")?.async("string")).toBe(
    files["components/Card.tsx"],
  );
  expect(await zip.file("src/App.tsx")?.async("string")).toBe(files["App.tsx"]);
  expect(
    await (
      await buildProjectZip(version, "Old")
    )
      .file("src/App.tsx")
      ?.async("string"),
  ).toBe(version.code);
});
