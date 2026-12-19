import { expect, it } from "vitest";
import { buildProjectZip } from "../apps/web/src/export-zip";

const version = {
  id: "v2",
  version_no: 2,
  base_version_no: 1,
  instruction: "Private conversation",
  options: { typescript: false, responsive: true },
  code: "export default function App() { return <main/> }",
  created_at: "",
  status: "succeeded",
};

it.each([
  ["vite", false, "main.jsx", "vite build"],
  ["vite", true, "main.tsx", "vite build"],
  ["next", false, "pages/index.jsx", "next build"],
  ["next", true, "pages/index.tsx", "next build"],
] as const)(
  "creates a runnable %s project (typescript=%s)",
  async (framework, typescript, entry, build) => {
    const zip = buildProjectZip(
      { ...version, options: { ...version.options, typescript } },
      "My design",
      framework,
    );
    const manifest = JSON.parse(
      await zip.file("package.json")!.async("string"),
    );
    expect(manifest.scripts.build).toContain(build);
    expect(manifest.scripts.lint).toContain("eslint");
    expect(zip.file("eslint.config.js")).toBeTruthy();
    expect(zip.file("tsconfig.json") !== null).toBe(typescript);
    expect(zip.file(".env.example")).toBeTruthy();
    expect(zip.file("README.md")).toBeTruthy();
    expect(zip.file("src/" + entry)).toBeTruthy();
    expect(zip.file("index.html") !== null).toBe(framework === "vite");
    expect(
      await zip
        .file("src/App." + (typescript ? "tsx" : "jsx"))!
        .async("string"),
    ).toBe(version.code);
  },
);

it("rejects source paths that can escape the starter directory or inject form fields", () => {
  for (const name of [
    "../package.json",
    "components/A][bad].js",
    "data/..\\.env",
  ]) {
    expect(() =>
      buildProjectZip(
        {
          ...version,
          files: { "App.jsx": version.code, [name]: "unexpected" },
        },
        "Design",
      ),
    ).toThrow(/path/i);
  }
});
