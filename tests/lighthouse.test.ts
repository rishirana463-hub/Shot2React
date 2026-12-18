import { once } from "node:events";
import { createServer } from "node:http";
import { expect, it } from "vitest";
import { buildPreview } from "../apps/api/src/renderer/browser";
import { performanceScore } from "../evals/lighthouse";

it("scores a sandboxed React preview at the requested viewport without network access", async () => {
  let requests = 0;
  const server = createServer((_req, res) => {
    requests++;
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing port");
    const html = await buildPreview(`
      export default function App() {
        if (window.origin !== "null" || innerWidth !== 390 || innerHeight !== 844) return null;
        return <main className="bg-black text-white p-6">Local fixture</main>;
      }
    `);
    // Issue a request before the generated document's own CSP can block it.
    const fixture = html.replace(
      "<head>",
      `<head><link rel="preload" as="image" href="http://127.0.0.1:${address.port}/">`,
    );
    const score = await performanceScore(fixture, { width: 390, height: 844 });
    expect(score).toBeGreaterThan(1);
    expect(score).toBeLessThanOrEqual(100);
    expect(requests).toBe(0);
  } finally {
    server.close();
  }
}, 75_000);
