import { describe, expect, it } from "vitest";
import { SSEParser, validateImage } from "@shot2react/shared";
describe("shared validation", () => {
  it("rejects unsupported image types and accepts a small webp", () => {
    expect(validateImage({ size: 10, type: "image/svg+xml" })).toMatch(/PNG/);
    expect(validateImage({ size: 10, type: "image/webp" })).toBeNull();
  });
  it("parses split SSE frames", () => {
    const p = new SSEParser();
    expect(p.push('event: delta\ndata: {"text":"hel')).toEqual([]);
    expect(p.push('lo"}\n\n')).toEqual([
      { event: "delta", data: { text: "hello" } },
    ]);
  });
});
