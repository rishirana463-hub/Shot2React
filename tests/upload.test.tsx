// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppProvider } from "../apps/web/src/context";
import { Library, NewProject } from "../apps/web/src/pages";

const image = (name: string) => new File(["abc"], name, { type: "image/png" });
const picker = () => screen.getByLabelText("Screenshot file");
function mount(entry = "/app/new") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["me"], {
    user: { id: "creator", name: "Creator" },
    usage: {
      used: 1,
      limit: 10,
      resetsAt: new Date(Date.now() + 60_000).toISOString(),
    },
  });
  client.setQueryData(["config"], { provider: "fake", dailyLimit: 10 });
  client.setQueryData(["projects", ""], {
    pages: [{ projects: [], nextCursor: null }],
    pageParams: [null],
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <AppProvider>
          <Routes>
            <Route path="/app" element={<Library />} />
            <Route path="/app/new" element={<NewProject />} />
            <Route path="/app/p/:id" element={<h1>Workspace</h1>} />
          </Routes>
        </AppProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps the chosen order across picker, paste and removal, then sends repeated image fields", async () => {
  let submitted: FormData | undefined;
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    if (url === "/api/projects" && options.method === "POST")
      submitted = options.body as FormData;
    return Response.json({ id: "project" });
  });
  mount();
  fireEvent.change(picker(), {
    target: { files: [image("one.png"), image("two.png")] },
  });
  fireEvent.paste(window, {
    clipboardData: { files: [image("three.png"), image("four.png")] },
  });
  expect(screen.getByText("two.png")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove one.png" }));
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  await screen.findByText("Workspace");
  expect(submitted?.get("title")).toBe("two");
  expect(submitted?.getAll("image").map((file) => (file as File).name)).toEqual(
    ["two.png", "three.png", "four.png"],
  );
});
it("rejects bad and over-limit batches without losing previous selections", () => {
  mount();
  fireEvent.change(picker(), { target: { files: [image("keep.png")] } });
  fireEvent.change(picker(), {
    target: {
      files: [
        image("second.png"),
        new File(["txt"], "bad.txt", { type: "text/plain" }),
      ],
    },
  });
  expect(screen.getByRole("alert").textContent).toMatch(/PNG/);
  expect(screen.queryByText("second.png")).toBeNull();
  fireEvent.change(picker(), {
    target: { files: ["a", "b", "c", "d"].map(image) },
  });
  expect(screen.getByRole("alert").textContent).toMatch(/4/);
  expect(screen.getByText("keep.png")).toBeTruthy();
});
it("moves a dropped batch from the library to the upload form and appends further drops once", () => {
  mount("/app");
  for (const names of [["first.png", "second.png"], ["third.png"]]) {
    fireEvent.drop(screen.getByRole("main"), {
      dataTransfer: { types: ["Files"], files: names.map(image) },
    });
  }
  expect(screen.getAllByText("first.png")).toHaveLength(1);
  expect(screen.getAllByText("second.png")).toHaveLength(1);
  expect(screen.getAllByText("third.png")).toHaveLength(1);
});
it.each(["ctrlKey", "metaKey"])("opens new project with %s + K", (modifier) => {
  mount("/app");
  fireEvent.keyDown(window, { key: "k", [modifier]: true });
  fireEvent.change(screen.getByLabelText("Search commands"), {
    target: { value: "nwpjt" },
  });
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  expect(picker()).toBeTruthy();
});

it("shows a sample download error next to the sample and clears it on retry", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(
      new Response("png", { headers: { "Content-Type": "image/png" } }),
    );
  vi.stubGlobal("fetch", fetchMock);
  mount();
  const button = screen.getByRole("button", { name: "Use sample screenshot" });
  fireEvent.click(button);
  const error = await screen.findByRole("alert");
  expect(error.closest("section")).toBe(button.closest("section"));
  expect(error.textContent).toContain("Try again");
  fireEvent.click(button);
  await screen.findByLabelText("Remove form-and-field.png");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the upload available for retry when the host rejects a large request before the API", async () => {
  vi.stubGlobal(
    "fetch",
    async () => new Response("Request too large", { status: 413 }),
  );
  mount();
  fireEvent.change(picker(), { target: { files: [image("keep.png")] } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /smaller|fewer/i,
  );
  expect(screen.getByText("keep.png")).toBeTruthy();
});
