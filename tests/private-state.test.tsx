// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "../apps/web/src/context";
import { api } from "../apps/web/src/lib";
import { Shell } from "../apps/web/src/components";
import { SettingsPage } from "../apps/web/src/pages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function PrivateState() {
  const { user, usage, pendingDrop, refresh } = useApp();
  return (
    <Shell>
      <output>
        {user?.id ?? "guest"}-{usage?.used ?? "none"}
      </output>
      <input aria-label="Draft" />
      <button
        onClick={() => {
          pendingDrop.current = {
            owner: user!.id,
            files: [new File(["private"], "private.png")],
          };
        }}
      >
        Drop file
      </button>
      <span>{pendingDrop.current?.owner ?? "No file"}</span>
      <button onClick={() => void refresh()}>Refresh</button>
      <button onClick={() => void api("/projects/private").catch(() => {})}>
        Open private
      </button>
    </Shell>
  );
}

function mount(settings = false) {
  let owner = "first";
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 20_000 } },
  });
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/config")
      return Response.json({
        provider: "fake",
        googleEnabled: false,
        dailyLimit: 10,
      });
    if (url === "/api/auth/logout") {
      owner = "";
      return Response.json({ ok: true });
    }
    if (!owner)
      return Response.json({ error: { message: "Sign in" } }, { status: 401 });
    const user = { id: owner, name: "Creator", email: owner + "@example.test" };
    if (url === "/api/me")
      return Response.json({
        user,
        usage: {
          used: owner === "first" ? 1 : 2,
          limit: 10,
          resetsAt: new Date(Date.now() + 60_000).toISOString(),
        },
      });
    if (url === "/api/me/export")
      return Response.json({
        user,
        projects: [],
        generations: [],
        shares: [],
        feedback: [],
      });
    throw new Error("Unexpected request " + url);
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AppProvider>
          {settings ? <SettingsPage /> : <PrivateState />}
        </AppProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return {
    client,
    switchAccount: (next: string) => {
      owner = next;
    },
  };
}

it.each(["logout", "expired", "unauthorized request", "switched"])(
  "clears private cache, usage, uploads and drafts when the session is %s",
  async (state) => {
    const { client, switchAccount } = mount();
    await screen.findByText("first-1");
    client.setQueryData(["projects", "search"], ["private"]);
    client.setQueryData(["project", "private"], { title: "private" });
    fireEvent.change(screen.getByLabelText("Draft"), {
      target: { value: "private" },
    });
    fireEvent.click(screen.getByText("Drop file"));
    if (state === "logout")
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    else {
      switchAccount(state === "switched" ? "second" : "");
      fireEvent.click(
        screen.getByText(
          state === "unauthorized request" ? "Open private" : "Refresh",
        ),
      );
    }
    await waitFor(() =>
      expect(screen.getByRole("status", { name: "" }).textContent).toBe(
        state === "switched" ? "second-2" : "guest-none",
      ),
    );
    expect(client.getQueryData(["project", "private"])).toBeUndefined();
    expect(client.getQueryData(["projects", "search"])).toBeUndefined();
    expect(screen.getByText("No file")).toBeTruthy();
    expect((screen.getByLabelText("Draft") as HTMLInputElement).value).toBe("");
  },
);

it("blocks an account download after a session change and allows retry", async () => {
  const { switchAccount } = mount(true);
  await screen.findByText("first@example.test");
  switchAccount("second");
  fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /account|session/i,
  );
  expect(
    (
      screen.getByRole("button", {
        name: "Download my data",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
});
