import { PreviewRenderError } from "../apps/api/src/visual";
import { afterEach, expect, it, vi } from "vitest";
import { GeminiProvider, describeGeminiError } from "../apps/api/src/model";
import { generate, type ProviderInput } from "../apps/api/src/llm";

vi.mock("../apps/api/src/config", () => ({
  config: {
    LLM_PROVIDER: "gemini",
    LLM_API_KEY: "test-only",
    LLM_MODEL: "gemini-2.5-flash",
    LLM_FALLBACK_MODEL: "gemini-3.1-flash-lite",
  },
}));
const scoreVisual = vi.hoisted(() => vi.fn());
const rendererAvailable = vi.hoisted(() => vi.fn(async () => true));
const verifyRender = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../apps/api/src/visual", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../apps/api/src/visual")>()),
  scoreVisual,
  rendererAvailable,
  verifyRender,
}));
afterEach(() => {
  vi.unstubAllGlobals();
  scoreVisual.mockReset();
});

const analysis = {
  layoutTree: [{ id: "hero", parent: "", layout: "centered grid" }],
  sections: ["Hero"],
  colors: ["#383838"],
  fonts: ["Georgia"],
  spacingScale: ["8px"],
  radii: [],
  shadows: [],
  icons: [],
  copy: ["Design"],
  interactiveElements: [],
  breakpoints: ["640px"],
};
const plan = {
  components: [
    {
      path: "components/Title.tsx",
      responsibility: "Brand heading",
      dependencies: [],
    },
  ],
};
function project(title: string) {
  return {
    files: [
      {
        path: "App.tsx",
        content:
          'import { Title } from "./components/Title"; export default function App(){return <main><Title /></main>}',
      },
      {
        path: "components/Title.tsx",
        content: `export function Title(){return <h1>${title}</h1>}`,
      },
    ],
  };
}
const approved = { issues: [], files: [] };
const input: ProviderInput = {
  image: Buffer.from("screenshot"),
  instruction: "Use a short greeting",
  options: { typescript: true, responsive: true },
  signal: new AbortController().signal,
};

// Exercise the real Gemini adapter and static checker. Only the external HTTP
// responses and browser scores are controlled by these tests.
const attemptedModels: string[] = [];
function model(...replies: unknown[]) {
  attemptedModels.length = 0;
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    attemptedModels.push(String(_url).split("/models/")[1]?.split(":")[0]);
    requests.push(String(init.body));
    const reply = replies.shift();
    if (reply === undefined) throw new Error("Unexpected model request");
    if (typeof reply === "number")
      return new Response("Model error", { status: reply });
    // Structured steps need a complete document. Simulate a broken SSE
    // segment on the old transport, even with a successful HTTP status.
    if (String(_url).includes(":streamGenerateContent"))
      return new Response('data: {"candidates":', {
        headers: { "Content-Type": "text/event-stream" },
      });
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: JSON.stringify(reply) }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 20,
        candidatesTokenCount: 5,
        thoughtsTokenCount: 2,
      },
    });
  });
  return requests;
}
async function run(overrides: Partial<ProviderInput> = {}) {
  const events = [];
  for await (const event of generate({ ...input, ...overrides }))
    events.push(event);
  return {
    code: events
      .filter((e) => e.type === "delta")
      .map((e) => e.text)
      .join(""),
    usage: events.filter((e) => e.type === "usage").at(-1),
    artifact: events.find((e) => e.type === "artifact"),
    stages: events.filter((e) => e.type === "stage"),
  };
}

it("checks sandbox availability before billing a high-fidelity request", async () => {
  rendererAvailable.mockResolvedValueOnce(false);
  const requests = model(analysis);
  await expect(
    run({ options: { ...input.options, fidelity: "high" } }),
  ).rejects.toThrow(/Fast mode/);
  expect(requests).toHaveLength(0);
});

it("uses the image, analysis, plan and critique and streams only the checked final component", async () => {
  const requests = model(analysis, plan, project("Draft"), {
    issues: ["Wrong title"],
    ...project("Reviewed"),
  });
  const drafts: string[] = [];
  const result = await run({
    onDraft: (phase, code) => drafts.push(phase + " " + code),
  });
  expect(result.code).toContain("Reviewed");
  expect(result.code).not.toMatch(/Draft|layoutTree|components\/Title/);
  expect(drafts).toEqual([
    expect.stringMatching(/^generated[\s\S]*Draft/),
    expect.stringMatching(/^reviewed[\s\S]*Reviewed/),
  ]);
  expect(result.artifact?.analysis).toEqual(analysis);
  expect(result.artifact?.files["components/Title.tsx"]).toContain("Reviewed");
  expect(result.usage).toMatchObject({
    promptTokens: 80,
    completionTokens: 28,
  });
  expect(result.stages.length).toBeGreaterThanOrEqual(4);
  expect(requests[1]).toContain("centered grid");
  expect(requests[2]).toContain("Brand heading");
  expect(requests[2]).toContain(input.image.toString("base64"));
  expect(requests[3]).toContain("Draft");
  for (const request of requests)
    expect(
      JSON.parse(request).generationConfig.responseJsonSchema,
    ).toBeDefined();
  expect(scoreVisual).not.toHaveBeenCalled();
}, 15000);

it("keeps TSX type-only diagnostics as warnings", async () => {
  const broken = project("{title}");
  broken.files[1].content =
    "const title: number = 'WrongType'; " + broken.files[1].content;
  const requests = model(analysis, plan, broken, approved);
  const result = await run();
  expect(result.code).toContain("WrongType");
  expect(requests).toHaveLength(4);
  expect(result.artifact?.warnings).toMatch(/TS2322/);
}, 15000);

it("stops after three unsuccessful repairs without publishing a draft", async () => {
  const bad = project("{MissingTitle}");
  const requests = model(analysis, plan, bad, bad, bad, bad);
  const deltas: string[] = [];
  await expect(
    (async () => {
      for await (const event of generate(input))
        if (event.type === "delta") deltas.push(event.text);
    })(),
  ).rejects.toThrow(/MissingTitle/);
  expect(requests).toHaveLength(6);
  expect(requests[5]).toMatch(/simpler/i);
  expect(deltas).toEqual([]);
}, 15000);

it("retains the best checked code and stops immediately on a visual regression", async () => {
  scoreVisual
    .mockResolvedValueOnce({ score: 0.7, feedback: "Move heading left" })
    .mockResolvedValueOnce({ score: 0.6, feedback: "Moved too far" });
  const requests = model(
    analysis,
    plan,
    project("Better"),
    approved,
    project("Worse"),
  );
  const result = await run({ options: { ...input.options, fidelity: "high" } });
  expect(requests).toHaveLength(5);
  expect(requests[4]).toContain("Move heading left");
  expect(result.artifact?.score).toBe(0.7);
  expect(result.code).toContain("Better");
  expect(result.artifact?.files["components/Title.tsx"]).toContain("Better");
}, 15000);

it("bounds visual correction to two additional attempts and preserves the best result", async () => {
  scoreVisual
    .mockResolvedValueOnce({ score: 0.2, feedback: "Spacing" })
    .mockResolvedValueOnce({ score: 0.5, feedback: "Typography" })
    .mockResolvedValueOnce({ score: 0.8, feedback: "Colors" });
  const requests = model(
    analysis,
    plan,
    project("Original"),
    approved,
    project("Closer"),
    project("Closest"),
  );
  const result = await run({ options: { ...input.options, fidelity: "high" } });
  expect(requests).toHaveLength(6);
  expect(result.artifact?.score).toBe(0.8);
  expect(result.code).toContain("Closest");
}, 15000);

it("keeps intentional refinements when later passes restore the original screenshot", async () => {
  model(analysis, plan, project("Original"), approved);
  const previous = await run();
  scoreVisual
    .mockResolvedValueOnce({ score: 0.75, feedback: "Heading differs" })
    .mockResolvedValueOnce({ score: 1, feedback: "Original" });
  model(
    plan,
    project("New title"),
    { issues: ["Heading differs"], ...project("Original") },
    project("Original"),
  );
  const result = await run({
    instruction: "Change the heading to New title",
    currentCode: previous.code,
    currentFiles: previous.artifact?.files,
    analysis,
    options: { ...input.options, fidelity: "high" },
  });
  expect(result.code).toContain("New title");
  expect(result.artifact?.score).toBe(0.75);
}, 20_000);

it("rejects malformed analysis without falling back to sample code", async () => {
  const requests = model({ layoutTree: "unstructured" });
  await expect(run()).rejects.toThrow(/layoutTree/);
  expect(requests).toHaveLength(1);
});

it("retries transient HTTP errors but propagates bad credentials", async () => {
  const requests = model(503, 401);
  await expect(run()).rejects.toMatchObject({ status: 401 });
  expect(requests).toHaveLength(2);
});

it("caps backoff at two retries for a persistent outage", async () => {
  const requests = model(429, 503, 503);
  await expect(run()).rejects.toMatchObject({ status: 503 });
  expect(requests).toHaveLength(3);
});

it("resumes the failed step on the backup model after a 503 and keeps the original analysis", async () => {
  const requests = model(analysis, plan, 503, project("Recovered"), approved);
  const result = await run();
  expect(attemptedModels).toEqual([
    "gemini-2.5-flash",
    "gemini-2.5-flash",
    "gemini-2.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite",
  ]);
  expect(requests[3]).toEqual(requests[2]);
  expect(result.stages.some((stage) => /backup/i.test(stage.text))).toBe(true);
  expect(result.code).toContain("Recovered");
  expect(result.usage).toMatchObject({
    promptTokens: 80,
    completionTokens: 28,
  });
}, 15000);

it("keeps a verified draft when review returns HTTP 503", async () => {
  const requests = model(analysis, plan, project("Ready"), 503, 503, 503);
  expect((await run()).code).toContain("Ready");
  expect(requests).toHaveLength(4);
}, 15000);

it("does not switch models for invalid credentials", async () => {
  const requests = model(403);
  await expect(run()).rejects.toMatchObject({ status: 403 });
  expect(requests).toHaveLength(1);
});

it("does not issue a model request after cancellation", async () => {
  const requests = model(analysis);
  await expect(run({ signal: AbortSignal.abort() })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(requests).toHaveLength(0);
});

it("uses stored analysis and the current version for a scoped refinement", async () => {
  const requests = model(plan, project("New"), approved);
  const result = await run({
    analysis,
    currentFiles: {
      "App.tsx": "export default function App(){return <main>Old</main>}",
    },
    regionImage: Buffer.from("crop"),
    references: [Buffer.from("secondary")],
  });
  expect(requests).toHaveLength(3);
  expect(requests[1]).toContain("Old");
  expect(requests[1]).toContain(Buffer.from("secondary").toString("base64"));
  expect(requests[1]).toContain(Buffer.from("crop").toString("base64"));
  expect(requests[1]).toContain("#383838");
  expect(result.code).toContain("New");
}, 15000);

it("restricts region refinements to planned modules even if a response rewrites the shell", async () => {
  const before = project("Previous");
  const after = project("Region change");
  const currentFiles = Object.fromEntries(
    before.files.map((file) => [file.path, file.content]),
  );
  after.files[0].content = after.files[0].content.replace(
    "<main>",
    "<main>Unrelated change",
  );
  model(analysis, plan, after, approved);
  const result = await run({ regionImage: Buffer.from("area"), currentFiles });
  expect(result.code).toContain("Region change");
  expect(result.code).not.toContain("Unrelated change");
});

it("propagates cancellation to the model stream without retries", async () => {
  const controller = new AbortController();
  const request = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener(
          "abort",
          () => reject(init.signal!.reason),
          { once: true },
        );
        controller.abort();
      }),
  );
  vi.stubGlobal("fetch", request);
  await expect(run({ signal: controller.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(request).toHaveBeenCalledOnce();
});

it("requests a complete structured repair with actionable static class diagnostics", async () => {
  const invalid = project("Broken");
  invalid.files[1].content =
    'export function Title(){const css="p-2";return <h1 className={css}>Title</h1>}';
  const requests = model(analysis, plan, invalid, project("Fixed"), approved);
  const result = await run();
  expect(result.code).toContain("Fixed");
  expect(JSON.parse(requests[3]).contents[0].parts[0].text).toMatch(
    /className=.*literal/i,
  );
  expect(requests[3]).toContain("components/Title.tsx: 1:");
}, 15000);

it("warns at startup about a missing model without printing the provider body", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { error: { message: "sensitive internal details" } },
      { status: 404 },
    ),
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await new GeminiProvider().checkModel();
    expect(warn).toHaveBeenCalledWith(
      "Gemini startup check:",
      expect.stringMatching(/LLM_MODEL/),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("sensitive");
  } finally {
    warn.mockRestore();
  }
});

it("identifies a provider timeout independently of user cancellation", async () => {
  const failure = new DOMException("request info", "TimeoutError");
  vi.stubGlobal("fetch", async () => {
    throw failure;
  });
  await expect(run()).rejects.toBe(failure);
  expect(describeGeminiError(failure)).toMatchObject({
    code: "GEMINI_TIMEOUT",
    status: 504,
  });
  expect(
    describeGeminiError(new DOMException("canceled", "AbortError")),
  ).toBeUndefined();
});

const one = (content: string) => ({ files: [{ path: "App.tsx", content }] });
const fixed = one("export default function App(){return <div>Fixed</div>}");
it.each([
  [
    "invalid JSX",
    "export default function App(){return <h1></div>}",
    /closing tag/,
  ],
  [
    "external image",
    "import Photo from 'next/image'; export default function App(){return <Photo/>}",
    /Cannot import/,
  ],
  [
    "invalid icon",
    "import {NoSuchIcon} from 'lucide-react';export default function App(){return <NoSuchIcon/>}",
    /NoSuchIcon/,
  ],
  [
    "undefined component",
    "export default function App(){return <Lost/>}",
    /Lost/,
  ],
  [
    "external font",
    "import 'https://example.org/font.css';export default function App(){return <main/>}",
    /Cannot import/,
  ],
  [
    "inline waveform height",
    "export default function App(){return <div style={{height:12}}/>}",
    /style/,
  ],
  [
    "dynamic Tailwind",
    "export default function App(){const h='h-4';return <div className={'bg-orange-500 '+h}/>}",
    /static Tailwind/,
  ],
] as const)(
  "repairs %s using the diagnostic and previous source",
  async (_label, source, expected) => {
    const requests = model(analysis, plan, one(source), fixed, approved);
    expect((await run()).code).toContain("Fixed");
    const prompt = JSON.parse(requests[3]).contents[0].parts.at(-1).text;
    const context = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
    expect(context.diagnostics).toMatch(expected);
    expect(context.files[0].content).toBe(source);
  },
  15000,
);
it("uses the third repair for a simpler TSX pass and keeps a valid draft if review fails checks", async () => {
  const broken = one("export default function App(){return <Lost/>}");
  const requests = model(analysis, plan, broken, broken, broken, fixed, {
    issues: ["bad"],
    ...broken,
  });
  const result = await run();
  expect(result.code).toContain("Fixed");
  expect(requests[5]).toMatch(/simpler/i);
  expect(requests[5]).toContain("Lost");
}, 15000);
it("repairs an offline runtime exception with prior source and a controlled diagnostic", async () => {
  verifyRender.mockRejectedValueOnce(
    new PreviewRenderError("TypeError: Cannot read properties of undefined"),
  );
  const requests = model(
    analysis,
    plan,
    one("export default function App(){throw new Error('boom')}"),
    fixed,
    approved,
  );
  expect((await run()).code).toContain("Fixed");
  expect(requests[3]).toContain(
    "TypeError: Cannot read properties of undefined",
  );
  expect(requests[3]).toContain("boom");
}, 15000);

it("ignores a malformed optional review after a verified single-file generation", async () => {
  model(analysis, plan, fixed, { issues: "invalid", files: [] });
  expect((await run()).code).toContain("Fixed");
});
it("does not spend repairs or send host errors to Gemini when the renderer cannot launch", async () => {
  verifyRender.mockRejectedValueOnce(
    new Error("Unable to start sandboxed Chromium for visual comparison."),
  );
  const requests = model(analysis, plan, fixed, approved);
  await expect(run()).rejects.toThrow(/sandboxed Chromium/);
  expect(requests).toHaveLength(3);
});
