// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Version } from "@shot2react/shared";
import { Workspace } from "../apps/web/src/workspace";

// jsdom has no native dialog methods.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
let provider = "gemini";
vi.mock("../apps/web/src/context", () => ({
  useApp: () => ({
    config: { provider },
    refresh: async () => {},
    notify: vi.fn(),
  }),
}));
vi.mock("../apps/web/src/preview", () => ({
  default: ({ code }: { code: string }) => (
    <output aria-label="Sandbox output">{code}</output>
  ),
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openWorkspace(
  mode = "gemini",
  blockedVersion?: number,
  source?: string,
) {
  provider = mode;
  const versions: Version[] = [3, 2, 1].map((n) => ({
    id: String(n),
    version_no: n,
    base_version_no: n === 1 ? null : 1,
    code: source ?? "Component " + n,
    previewCode: n === blockedVersion ? null : undefined,
    options: { typescript: false, responsive: true },
    status: "succeeded",
    instruction: "Request " + n,
    created_at: "2026-12-01",
    analysis: { colors: ["#225544"], fonts: ["Inter"] },
  }));
  const writes: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    if (options.method) {
      writes.push({
        url,
        method: options.method,
        body: JSON.parse(String(options.body)),
      });
      if (url.endsWith("/generations"))
        return Response.json(
          { error: { message: "Retry later" } },
          { status: 503 },
        );
      return Response.json({ ok: true });
    }
    return Response.json({
      id: "a",
      title: "Fixture",
      versions,
      image_width: 400,
      image_height: 200,
      references: [{ width: 300, height: 600 }],
    });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/app/p/a"]}>
        <Routes>
          <Route path="/app/p/:projectId" element={<Workspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  // Wait for the lazy preview mount before starting the fake debounce clock.
  const output = await screen.findByRole(
    "status",
    { name: "Sandbox output" },
    { timeout: 4000 },
  );
  expect(output.textContent).toBe(source ?? "Component 3");
  return writes;
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("drops the old preview immediately and only starts the last version in a burst", async () => {
  await openWorkspace();
  vi.useFakeTimers();
  const select = (number: number) =>
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp("Version " + number) }),
    );
  select(2);
  expect(screen.queryByText("Component 3")).toBeNull();
  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(screen.queryByText("Component 2")).toBeNull();
  select(1);
  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(screen.queryByText("Component 2")).toBeNull();
  expect(screen.queryByText("Component 1")).toBeNull();
  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(screen.getByText("Component 1")).toBeTruthy();
  expect(screen.queryByText("Component 2")).toBeNull();
});

it("cancels queued previews when the selected source is blocked", async () => {
  await openWorkspace("gemini", 1);
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", { name: /Version 2/ }));
  fireEvent.click(screen.getByRole("button", { name: /Version 1/ }));
  expect(screen.getByText(/failed the current preview checks/)).toBeTruthy();
  act(() => {
    vi.advanceTimersByTime(500);
  });
  expect(screen.queryByText(/^Component \d$/)).toBeNull();
  click("Code");
  expect(screen.getByText("Component 1")).toBeTruthy();
});

it("sends a bounded keyboard-selected region of the active reference and keeps the prompt on failure", async () => {
  const writes = await openWorkspace();
  change("Output format", "tsx");
  change("Reference screenshot", "1");
  expect(
    screen.getByRole("link", { name: /View original/ }).getAttribute("href"),
  ).toMatch(/image\?index=1$/);
  click("Select region");
  change("Left (%)", "85");
  change("Width (%)", "40");
  expect(
    screen.getByRole("button", { name: "Use region" }).hasAttribute("disabled"),
  ).toBe(true);
  change("Left (%)", "10");
  change("Top (%)", "20");
  change("Height (%)", "50");
  change("Region prompt", "Dark mode");
  click("Use region");
  expect(screen.getByLabelText("Output format").hasAttribute("disabled")).toBe(
    true,
  );
  click("Refine");
  await screen.findByText("Retry later");
  expect(writes[0].body).toMatchObject({
    baseVersionNo: 3,
    options: { typescript: false },
    region: { index: 1, x: 0.1, y: 0.2, width: 0.4, height: 0.5 },
    instruction: "Dark mode",
  });
  expect(screen.getByDisplayValue("Dark mode")).toBeTruthy();
  click("Clear region");
  click("Refine");
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1].body).not.toHaveProperty("region");
});

it("regenerates with explicit token changes only", async () => {
  const writes = await openWorkspace();
  click("Design tokens");
  expect(
    screen.getByRole("button", { name: "Regenerate" }).hasAttribute("disabled"),
  ).toBe(true);
  change("Color 1", "#abcd");
  change("Font 1", "Georgia");
  expect(screen.getByLabelText("Token preview").style.fontFamily).toContain(
    "Georgia",
  );
  click("Regenerate");
  await screen.findByText("Retry later");
  expect(writes[0].body).toMatchObject({
    baseVersionNo: 3,
    tokens: { colors: ["#abcd"], fonts: ["Georgia"] },
  });
  click("Refine");
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1].body).not.toHaveProperty("tokens");
});

it("keeps sample edits honest and undoes to the branch parent instead of the previous version number", async () => {
  const writes = await openWorkspace("fake");
  for (const name of ["Design tokens", "Select region"])
    expect(screen.getByRole("button", { name }).hasAttribute("disabled")).toBe(
      true,
    );
  fireEvent.click(screen.getByText("Chat history"));
  const history = within(screen.getByRole("list", { name: "Edit history" }));
  expect(history.queryByText("Request 2")).toBeNull();
  expect(history.getByText("Request 1")).toBeTruthy();
  click("Undo");
  expect(writes[0]).toEqual({
    url: "/api/projects/a/restore",
    method: "POST",
    body: { versionNo: 1 },
  });
});

it("labels only the selected version and compares both sources and isolated previews", async () => {
  const writes = await openWorkspace();
  click("Name version");
  change("Version name", "Homepage");
  click("Save name");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes[0]).toEqual({
    url: "/api/projects/a/generations/3",
    method: "PATCH",
    body: { name: "Homepage" },
  });
  click("Compare");
  const dialog = within(screen.getByRole("dialog"));
  expect(
    dialog.getByRole("region", { name: "Version differences" }).textContent,
  ).toContain("Component 1");
  fireEvent.click(dialog.getByRole("button", { name: "Preview" }));
  expect(await dialog.findByText("Component 1")).toBeTruthy();
  expect(dialog.getByText("Component 3")).toBeTruthy();
});

it("only loads isolated version thumbnails on request and respects blocked previews", async () => {
  await openWorkspace("gemini", 2);
  click("Show live thumbnails");
  await waitFor(() =>
    expect(screen.getAllByText("Component 3")).toHaveLength(2),
  );
  expect(screen.queryByText("Component 2")).toBeNull();
  click("Hide live thumbnails");
  expect(screen.getAllByText("Component 3")).toHaveLength(1);
});

it("tracks actual stage frames, preserves streamed code and reports interruption", async () => {
  await openWorkspace();
  const previous = globalThis.fetch;
  let writer!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller;
    },
  });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/generations")
      ? Promise.resolve(new Response(stream))
      : previous(url, init),
  );
  click("Refine");
  const send = (event: string, data: object) =>
    writer.enqueue(
      new TextEncoder().encode(
        "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n",
      ),
    );
  for (const [text, step] of [
    ["Analyzing layout and typography", "Analyze"],
    ["Planning components", "Plan"],
    ["Generating React files", "Generate"],
    ["Checking code", "Verify"],
  ]) {
    await act(async () => send("stage", { text }));
    expect(screen.getByText(step).getAttribute("aria-current")).toBe("step");
  }
  await act(async () =>
    send("delta", { text: "export default function Card()" }),
  );
  expect(screen.getByLabelText("Component source code").textContent).toContain(
    "function Card()",
  );
  expect(
    screen.getByRole("img", { name: "Scanning the reference screenshot" }),
  ).toBeTruthy();
  await act(async () => writer.close());
  await screen.findByText(/stream ended early/);
  expect(screen.queryByLabelText("Generation progress")).toBeNull();
});

it("scrubs versions without restoring or writing to the project", async () => {
  const writes = await openWorkspace();
  change("Scrub versions", "1");
  expect(await screen.findByText("Component 2")).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: /Version 2/ })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(writes).toEqual([]);
});

it("snaps code width and lets the keyboard leave the snap point", async () => {
  vi.stubGlobal("innerWidth", 1440);
  await openWorkspace();
  const divider = screen.getByRole("separator", { name: "Resize code" });
  fireEvent.keyDown(divider, { key: "ArrowRight" });
  expect(divider.getAttribute("aria-valuenow")).toBe("400");
  fireEvent.keyDown(divider, { key: "ArrowRight" });
  expect(divider.getAttribute("aria-valuenow")).toBe("420");
  const lines = screen.getByLabelText("Component source code");
  expect(lines.textContent).toBe("Component 3");
});

it("inspects JSX by keyboard and rejects malformed or unrelated frame messages", async () => {
  vi.stubGlobal("innerWidth", 1440);
  const source =
    "export default () => (\n<main>\n<button>Order</button>\n</main>)";
  await openWorkspace("fake", undefined, source);
  const lines = screen.getByLabelText("Component source code");
  expect(lines.textContent).toBe(source);
  const inspected = () =>
    lines.querySelector("[data-inspected]")?.getAttribute("data-line");
  fireEvent.keyDown(lines, { key: "ArrowDown" });
  expect(inspected()).toEqual("2");
  fireEvent.keyDown(lines, { key: "ArrowDown" });
  expect(inspected()).toEqual("3");
  fireEvent.keyDown(lines, { key: "Escape" });
  expect(inspected()).toBeUndefined();
  const preview = document.createElement("div");
  preview.className = "sp-preview";
  const iframe = document.createElement("iframe");
  const origin = "https://sandbox.codesandbox.io";
  iframe.src = origin;
  preview.append(iframe);
  screen.getByLabelText("Sandbox output").parentElement!.append(preview);
  const send = (
    line: unknown,
    sender: Window | null = iframe.contentWindow,
    site = origin,
  ) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: site,
        source: sender,
        data: { type: "s2r:line", line },
      }),
    );
  send(2, window);
  send(3, iframe.contentWindow, "https://example.org");
  send("2");
  expect(inspected()).toBeUndefined();
  send(3);
  expect(inspected()).toEqual("3");
  send(0);
  expect(inspected()).toBeUndefined();
});

it("shows the server's Gemini retry interval after an SSE failure", async () => {
  await openWorkspace("gemini");
  const previous = globalThis.fetch;
  const message =
    "Gemini rate limit reached. Retry in 17 seconds. No credit used.";
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/generations")
      ? Promise.resolve(
          new Response(
            "event: error\ndata: " +
              JSON.stringify({ code: "GEMINI_RATE_LIMIT", message }) +
              "\n\n",
          ),
        )
      : previous(url, init),
  );
  change("Generation instructions", "Change the title");
  click("Refine");
  expect((await screen.findByRole("alert")).textContent).toBe(message);
  expect(screen.queryByLabelText("Generation progress")).toBeNull();
});

it("keeps the specific preview check in a closed disclosure until requested", async () => {
  await openWorkspace("gemini");
  const previous = globalThis.fetch;
  const detail = "App.tsx:3:9 TS2304: Cannot find name 'Title'.";
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/generations")
      ? Promise.resolve(
          new Response(
            "event: error\ndata: " +
              JSON.stringify({ message: "Preview failed.", details: detail }) +
              "\n\n",
          ),
        )
      : previous(url, init),
  );
  change("Generation instructions", "Update");
  click("Refine");
  const summary = await screen.findByText("Preview check details");
  expect(summary.closest("details")?.open).toBe(false);
  fireEvent.click(summary);
  expect(screen.getByText(detail)).toBeTruthy();
});
