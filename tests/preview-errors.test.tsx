// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Project, Version } from "@shot2react/shared";
import { PreviewErrorListener } from "../apps/web/src/preview";
import { Workspace } from "../apps/web/src/workspace";
import { api } from "../apps/web/src/lib";

const sandbox = vi.hoisted(() => {
  const listeners = new Set<(event: any) => void>();
  return {
    listeners,
    state: {
      error: null as null | { message: string; path?: string; line?: number },
    },
    listen: vi.fn((listener: (event: any) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
  };
});
vi.mock("@codesandbox/sandpack-react", () => ({
  useSandpack: () => ({ sandpack: sandbox.state, listen: sandbox.listen }),
  SandpackProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  SandpackLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
  SandpackPreview: () => <div>Isolated preview fixture</div>,
}));
vi.mock("../apps/web/src/context", () => ({
  useApp: () => ({
    user: { id: "user", name: "Creator" },
    usage: { used: 2, limit: 10, resetsAt: "2099-01-01T00:00:00.000Z" },
    config: { provider: "fake" },
    refresh: vi.fn(),
    notify: vi.fn(),
  }),
}));
vi.mock("../apps/web/src/lib", async (original) => ({
  ...(await original<typeof import("../apps/web/src/lib")>()),
  api: vi.fn(),
}));
beforeEach(() => {
  sandbox.listeners.clear();
  sandbox.state.error = null;
  sandbox.listen.mockClear();
  vi.mocked(api).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const emit = (message: unknown) =>
  act(() => {
    for (const listener of sandbox.listeners) listener(message);
  });
const compileError = {
  type: "action",
  action: "show-error",
  title: "SyntaxError",
  message: "Unexpected token",
  path: "/App.tsx",
  line: 12,
  column: 8,
};
const runtimeError = {
  type: "action",
  action: "show-error",
  title: "ReferenceError",
  message: "MissingCard is not defined",
  path: "/App.tsx",
  line: 6,
  column: 3,
};

describe("Sandpack preview error listener", () => {
  it.each([compileError, runtimeError])(
    "captures $title with source location",
    (event) => {
      const onError = vi.fn();
      render(<PreviewErrorListener onError={onError} />);
      expect(onError).not.toHaveBeenCalled();
      emit(event);
      expect(onError).toHaveBeenLastCalledWith(
        `${event.title}\n${event.message}\n${event.path}:${event.line}:${event.column}`,
      );
    },
  );
  it("does not erase a runtime error on compile done, and clears it when another run starts", () => {
    const onError = vi.fn();
    render(<PreviewErrorListener onError={onError} />);
    emit(runtimeError);
    emit({ type: "done", compilatonError: false });
    expect(onError).toHaveBeenCalledTimes(1);
    emit({ type: "start" });
    expect(onError).toHaveBeenLastCalledWith("");
  });
  it("captures an existing compile error and unsubscribes on unmount, ignoring late events", () => {
    sandbox.state.error = {
      message: "Cannot resolve import",
      path: "/App.js",
      line: 1,
    };
    const onError = vi.fn();
    const view = render(<PreviewErrorListener onError={onError} />);
    expect(onError).toHaveBeenCalledWith("Cannot resolve import\n/App.js:1");
    const queued = [...sandbox.listeners][0];
    view.unmount();
    expect(sandbox.listeners.size).toBe(0);
    queued(runtimeError);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

const v1: Version = {
  id: "one",
  version_no: 1,
  base_version_no: null,
  instruction: "First version",
  options: { typescript: true, responsive: false },
  code: "export default function App(){return <MissingCard/>}",
  status: "succeeded",
  created_at: "2026-09-22T00:00:00Z",
};
const v2: Version = {
  ...v1,
  id: "two",
  version_no: 2,
  base_version_no: 1,
  instruction: "Another direction",
  options: { typescript: false, responsive: true },
  code: "export default function App(){return <main>Hello</main>}",
};
const v3: Version = {
  ...v1,
  id: "three",
  version_no: 3,
  base_version_no: 1,
  instruction: "Fix this preview error",
  code: "export default function App(){return <main>Fixed</main>}",
};
function mountWorkspace(project: Project) {
  vi.mocked(api).mockImplementation(async () => project as any);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/app/p/project"]}>
        <Routes>
          <Route path="/app/p/:projectId" element={<Workspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
function completedResponse() {
  const bytes = new TextEncoder().encode(
    "event: delta\ndata: " +
      JSON.stringify({ text: v3.code }) +
      "\n\nevent: done\ndata: " +
      JSON.stringify({ id: v3.id, versionNo: 3, code: v3.code }) +
      "\n\n",
  );
  return {
    ok: true,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  };
}
describe("FR-11 Fix with AI", () => {
  it("recovers the saved version when the final event is lost after commit", async () => {
    const project: Project = {
      id: "project",
      title: "Example",
      created_at: v1.created_at,
      updated_at: v1.created_at,
      image_width: 100,
      image_height: 100,
      versions: [v1],
    };
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const key = new Headers(init.headers).get("Idempotency-Key");
      vi.mocked(api).mockResolvedValue({
        ...project,
        versions: [{ ...v3, idempotency_key: key }, v1],
      });
      return new Response('event: start\ndata: {"versionNo":3}\n\n');
    });
    mountWorkspace(project);
    fireEvent.change(await screen.findByLabelText("Generation instructions"), {
      target: { value: "Add a footer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Refine" }));
    await screen.findByRole("button", { name: /Version 3/ });
    await waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            "Generation instructions",
          ) as HTMLTextAreaElement
        ).value,
      ).toBe(""),
    );
    expect(screen.queryByText(/stream ended early/i)).toBeNull();
  });

  it("reuses a request key after a truncated stream, then starts a fresh request after success", async () => {
    const keys: (string | null)[] = [];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      keys.push(new Headers(init.headers).get("Idempotency-Key"));
      if (keys.length === 1)
        return new Response('event: start\ndata: {"versionNo":3}\n\n');
      return completedResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    mountWorkspace({
      id: "project",
      title: "Example",
      created_at: v1.created_at,
      updated_at: v1.created_at,
      image_width: 100,
      image_height: 100,
      versions: [v1],
    });
    const refine = async () =>
      fireEvent.click(await screen.findByRole("button", { name: "Refine" }));
    await refine();
    await screen.findByText(/stream ended early/i);
    await refine();
    await refine();
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[0]).toMatch(/^[a-f0-9-]{36}$/i);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("shows only on error; fixes the selected older version using its own options and displays the new version", async () => {
    const project: Project = {
      id: "project",
      title: "Example",
      created_at: v1.created_at,
      updated_at: v2.created_at,
      image_width: 100,
      image_height: 100,
      versions: [v2, v1],
      shares: [],
    };
    const fetchMock = vi.fn(async () => {
      project.versions = [v3, v2, v1];
      return completedResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    mountWorkspace(project);
    await screen.findByText("Isolated preview fixture");
    await waitFor(() => expect(sandbox.listeners.size).toBe(1));
    expect(screen.queryByRole("button", { name: "Fix with AI" })).toBeNull();
    emit(runtimeError);
    await screen.findByRole("button", { name: "Fix with AI" });
    fireEvent.click(screen.getByRole("button", { name: /Version 1/ }));
    expect(screen.queryByRole("button", { name: "Fix with AI" })).toBeNull();
    await screen.findByText("Isolated preview fixture");
    await waitFor(() => expect(sandbox.listeners.size).toBe(1));
    emit(runtimeError);
    // Changing composer options must not change the target version's language during repair.
    fireEvent.change(screen.getByLabelText("Output format"), {
      target: { value: "jsx" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Fix with AI" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const [url, options] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/projects/project/generations");
    expect(JSON.parse(options.body as string)).toEqual({
      instruction:
        "Fix this preview error: ReferenceError\nMissingCard is not defined\n/App.tsx:6:3",
      baseVersionNo: 1,
      options: v1.options,
    });
    await screen.findByRole("button", { name: /Version 3/ });
    expect(screen.getByRole("button", { name: /Version 1/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Version 2/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fix with AI" })).toBeNull();
  });
  it("keeps the error available to retry after generation fails and bounds long error instructions", async () => {
    const project: Project = {
      id: "project",
      title: "Example",
      created_at: v1.created_at,
      updated_at: v1.created_at,
      image_width: 100,
      image_height: 100,
      versions: [v1],
      shares: [],
    };
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: { message: "AI unavailable. Retry." } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    mountWorkspace(project);
    await screen.findByText("Isolated preview fixture");
    emit({ ...compileError, message: "Unexpected token " + "x".repeat(5000) });
    fireEvent.click(screen.getByRole("button", { name: "Fix with AI" }));
    await screen.findByText("AI unavailable. Retry.");
    await screen.findByRole("button", { name: "Fix with AI" });
    const [, options] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(options.body as string).instruction).toHaveLength(1000);
    expect(project.versions).toHaveLength(1);
  });
});
