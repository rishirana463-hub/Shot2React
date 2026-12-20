// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Library } from "../apps/web/src/pages";
import { Workspace } from "../apps/web/src/workspace";
import { UsageMeter } from "../apps/web/src/UsageMeter";
import { api } from "../apps/web/src/lib";

vi.mock("../apps/web/src/context", () => ({
  useApp: () => ({
    user: { id: "user", name: "Creator", email: "creator@example.test" },
    usage: { used: 4, limit: 4, resetsAt: "2099-01-02T00:00:00.000Z" },
    config: { provider: "fake" },
    refresh: vi.fn(),
    notify: vi.fn(),
  }),
}));
vi.mock("../apps/web/src/lib", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../apps/web/src/lib")>()),
  api: vi.fn(),
}));
afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api).mockReset();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
function mount(children: ReactNode, entry = "/app") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>
    </QueryClientProvider>,
  );
}
describe("FR-06 library UI", () => {
  it("lists thumbnails, searches, renames, and asks for confirmation before deleting", async () => {
    let projects = [
      {
        id: "project",
        title: "Dashboard",
        version_count: 1,
        updated_at: "2026-09-22T00:00:00.000Z",
      },
    ];
    vi.mocked(api).mockImplementation(async (url, options = {}) => {
      if (url.startsWith("/projects?")) {
        const q = new URL("http://test" + url).searchParams.get("q") || "";
        return {
          projects: projects.filter((p) =>
            p.title.toLowerCase().includes(q.toLowerCase()),
          ),
          nextCursor: null,
        } as any;
      }
      if (options.method === "PATCH") {
        projects = projects.map((p) => ({
          ...p,
          title: JSON.parse(options.body as string).title,
        }));
        return { ok: true } as any;
      }
      if (options.method === "DELETE") {
        projects = [];
        return { ok: true } as any;
      }
      throw new Error("Unexpected request: " + url);
    });
    mount(<Library />);
    expect(
      (
        await screen.findByRole("img", { name: "Dashboard screenshot" })
      ).getAttribute("src"),
    ).toBe("/api/projects/project/image");
    expect(screen.getByLabelText("Preview Dashboard")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Search projects" }), {
      target: { value: "missing" },
    });
    await screen.findByText("No projects found");
    fireEvent.change(screen.getByRole("textbox", { name: "Search projects" }), {
      target: { value: "" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Rename Dashboard" }),
    );
    fireEvent.change(screen.getByLabelText("Project name"), {
      target: { value: "New dashboard" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await screen.findByRole("heading", { name: "New dashboard" });
    fireEvent.click(
      screen.getByRole("button", { name: "Delete New dashboard" }),
    );
    await screen.findByText("Delete this project?");
    expect(
      vi.mocked(api).mock.calls.some(([, o]) => o?.method === "DELETE"),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Delete this project?")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Delete New dashboard" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    await screen.findByText("Make room for your next idea.");
    expect(
      vi.mocked(api).mock.calls.filter(([, o]) => o?.method === "DELETE"),
    ).toHaveLength(1);
  });
});
describe("FR-08 usage UI", () => {
  it("shows the server count, accessible meter, and reset time at the limit", () => {
    render(
      <UsageMeter
        usage={{ used: 4, limit: 4, resetsAt: "2099-01-02T00:00:00.000Z" }}
      />,
    );
    expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("4");
    expect(screen.getByText("4 / 4")).toBeTruthy();
    expect(screen.getByText(/Daily limit reached/)).toBeTruthy();
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe(
      "2099-01-02T00:00:00.000Z",
    );
  });
  it("disables Generate and displays the reset time when the quota is full", async () => {
    vi.mocked(api).mockResolvedValue({
      id: "project",
      title: "Test project",
      image_width: 100,
      image_height: 100,
      versions: [],
      shares: [],
    } as any);
    mount(
      <Routes>
        <Route path="/app/p/:projectId" element={<Workspace />} />
      </Routes>,
      "/app/p/project",
    );
    const generate = await screen.findByRole("button", { name: "Generate" });
    expect((generate as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText(/Daily limit reached/).length).toBeGreaterThan(
      0,
    );
    fireEvent.click(generate);
    await waitFor(() => expect(vi.mocked(api).mock.calls).toHaveLength(1));
  });
});
