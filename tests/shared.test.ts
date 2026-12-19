import { describe, expect, it } from "vitest";
import { SSEParser, validateImage } from "@shot2react/shared";
describe("shared validation", () => {
  it("handles CRLF split between chunks and ignores heartbeat comments", () => {
    const parser = new SSEParser();
    const frames = Array.from(
      ': heartbeat\r\n\r\nevent: stage\r\ndata: {"text":"你好"}\r\n\r\n',
    ).flatMap((char) => parser.push(char));
    expect(frames).toEqual([{ event: "stage", data: { text: "你好" } }]);
  });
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
