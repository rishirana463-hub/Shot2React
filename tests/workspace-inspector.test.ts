import { expect, it } from "vitest";
import { instrumentPreview } from "../apps/web/src/workspace-inspector";
import { detectBands } from "../apps/web/src/workspace-scan";

it("links real JSX to matching line numbers without touching strings, types or component props", () => {
  const code =
    'const text = "<button>";\nconst ids = new Set<string>();\nexport default () => <main>\n  <Card /><button>{text}</button></main>';
  expect(instrumentPreview(code)).toBe(
    'const text = "<button>";\nconst ids = new Set<string>();\nexport default () => <main data-shot-line="3">\n  <Card /><button data-shot-line="4">{text}</button></main>',
  );
  expect(instrumentPreview("return <")).toBe("return <");
});

it("detects horizontal bands from pixel differences and leaves a uniform reference alone", () => {
  const image = new Uint8ClampedArray(100 * 4 * 4);
  expect(detectBands(image, 4, 100)).toEqual([]);
  image.fill(255, 20 * 16, 60 * 16);
  expect(detectBands(image, 4, 100)).toEqual([
    { top: 0, height: 20 },
    { top: 20, height: 40 },
    { top: 60, height: 40 },
  ]);
});

it("prefers empty gutters to dark text and chart edges within a panel", () => {
  const pixels = new Uint8ClampedArray(100 * 20 * 4).fill(245);
  for (let y = 0; y < 100; y++) {
    if (y >= 41 && y < 49) continue;
    for (let x = 1; x < 19; x++) {
      const offset = (y * 20 + x) * 4;
      const ink = y === 21 || (y >= 68 && y < 77);
      pixels.fill(ink ? 0 : 255, offset, offset + 3);
    }
  }
  expect(detectBands(pixels, 20, 100)).toEqual([
    { top: 0, height: 45 },
    { top: 45, height: 55 },
  ]);
});
