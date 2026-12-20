import { createServer } from "node:http";
import { once } from "node:events";
import sharp from "sharp";
import { expect, it } from "vitest";
import { scoreVisual } from "../apps/api/src/visual";
import { compareVisual } from "../apps/api/src/renderer/compare";
import { buildPreview } from "../apps/api/src/renderer/browser";

function reference(width = 120, height = 96, background = "black") {
  return sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();
}

it("locates a misplaced region, measures SSIM and counts mismatched pixels", async () => {
  const original = await reference();
  const changed = await sharp(original)
    .composite([{ input: await reference(40, 32, "white"), left: 0, top: 0 }])
    .png()
    .toBuffer();
  const result = await compareVisual(original, changed, {
    overflowX: 0,
    overflowY: 0,
  });
  expect(result.ssim).toBeCloseTo(8 / 9, 3);
  expect(result.pixelSimilarity).toBeCloseTo(8 / 9, 3);
  expect(result.feedback).toMatch(/top.left/i);
});

it("identifies how far a section boundary moved in the rendered layout", async () => {
  const header = async (height: number) =>
    sharp(await reference())
      .composite([
        { input: await reference(120, height, "white"), left: 0, top: 0 },
      ])
      .png()
      .toBuffer();
  const result = await compareVisual(await header(24), await header(48), {
    overflowX: 0,
    overflowY: 0,
  });
  expect(result.feedback).toMatch(/horizontal edge.+25%.+50%/i);
});

it("renders TSX at reference size with offline Tailwind, React and lucide", async () => {
  const result = await scoreVisual(
    await reference(),
    `import { Leaf } from "lucide-react";
    export default function App() {
      const color: string = "bg-black";
      return <main className={color + " h-screen md:bg-white"}><Leaf className="hidden"/></main>;
    }`,
    AbortSignal.timeout(20_000),
  );
  expect(result.score).toBeCloseTo(1);
}, 25_000);

it("penalizes layout overflow even when the visible pixels match", async () => {
  const result = await scoreVisual(
    await reference(),
    'export default () => <main className="bg-black h-screen w-[160px]" />',
    AbortSignal.timeout(20_000),
  );
  expect(result.score).toBeLessThan(1);
  expect(result.feedback).toMatch(/horizontal overflow.{0,10}40px/i);
}, 25_000);

it("keeps generated imports out of the host filesystem", async () => {
  await expect(
    buildPreview(`import config from "../../package.json";
    export default () => <main>{config.name}</main>`),
  ).rejects.toThrow(/unsupported preview import/i);
});

it("blocks network requests even if a component bypasses static checks", async () => {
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
    const url = "http://127.0.0.1:" + address.port;
    const result = await scoreVisual(
      await reference(),
      `fetch("${url}").catch(() => {});
      let isolated = false;
      try { void navigator.serviceWorker } catch { isolated = true; }
      if (!isolated) throw Error("Service workers exposed");
      export default () => <main className="h-screen bg-black"><img className="hidden" src="${url}"/></main>`,
      AbortSignal.timeout(20_000),
    );
    expect(result.score).toBeCloseTo(1);
    expect(requests).toBe(0);
  } finally {
    server.close();
  }
}, 25_000);

it("rejects excessive dimensions and honors cancellation before and during a render", async () => {
  const code = "export default () => { while (true) {} }";
  const original = await reference();
  await expect(
    scoreVisual(await reference(10000, 1), code, AbortSignal.timeout(5000)),
  ).rejects.toThrow(/dimension/i);
  await expect(
    scoreVisual(original, code, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
  await expect(
    scoreVisual(original, code, AbortSignal.timeout(500)),
  ).rejects.toMatchObject({ name: "TimeoutError" });
});

it("identifies the runtime failure without forwarding arbitrary page content", async () => {
  await expect(
    scoreVisual(
      await reference(),
      "export default function App(){ const value = undefined; return <main>{value.privateMarker}</main> }",
      AbortSignal.timeout(20_000),
    ),
  ).rejects.toThrow(/^TypeError: Cannot read properties of undefined$/);
}, 25_000);
