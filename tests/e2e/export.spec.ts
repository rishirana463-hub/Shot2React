import { test, expect } from "@playwright/test";
import { buildProjectZip } from "../../apps/web/src/export-zip";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { promisify } from "node:util";
import JSZip from "jszip";
import type { Version } from "@shot2react/shared";

const host = "127.0.0.1";
const npm =
  process.env.npm_execpath ||
  path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");

async function availablePort() {
  const listener = createServer().listen(0, host);
  await once(listener, "listening");
  const { port } = listener.address() as AddressInfo;
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  return String(port);
}

for (const framework of ["vite", "next"] as const) {
  const next = framework === "next";
  for (const typescript of [false, true]) {
    test(`${next ? "Next.js" : "Vite"} ${typescript ? "TSX" : "JSX"} ZIP installs, lints, builds and renders interactive styled React`, async ({
      page,
    }) => {
      test.setTimeout(360000);
      const directory = await mkdtemp(path.join(tmpdir(), "s2r-export-"));
      let server: ReturnType<typeof spawn> | undefined;
      try {
        const code = `import { useState } from "react";
export default function App() {
  const title${typescript ? ": string" : ""} = "Export works";
  const [count, setCount] = useState(0);
  return <main>
    <h1 className="text-3xl text-green-800">{title}</h1>
    <button onClick={() => setCount(count + 1)}>Clicks {count}</button>
  </main>;
}`;
        const zip = await JSZip.loadAsync(
          await buildProjectZip(
            { code, options: { typescript, responsive: true } } as Version,
            "Export example",
            framework,
          ).generateAsync({ type: "nodebuffer" }),
        );
        for (const entry of Object.values(zip.files)) {
          if (entry.dir) continue;
          const file = path.join(directory, entry.name);
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(file, await entry.async("nodebuffer"));
        }
        const options = {
          cwd: directory,
          windowsHide: true,
          env: {
            ...process.env,
            NEXT_TELEMETRY_DISABLED: "1",
            // Limit Next.js build workers and Turbopack threads on large hosts.
            CIRCLE_NODE_TOTAL: "2",
            RAYON_NUM_THREADS: "2",
          },
        };
        const runNpm = (timeout: number, ...args: string[]) =>
          promisify(execFile)(process.execPath, [npm, ...args], {
            ...options,
            timeout,
          });
        await runNpm(
          120000,
          "install",
          "--no-audit",
          "--no-fund",
          "--prefer-offline",
        );
        await runNpm(30000, "run", "lint");
        await runNpm(120000, "run", "build");
        const port = await availablePort();
        const url = `http://${host}:${port}`;
        server = spawn(
          process.execPath,
          next
            ? [npm, "run", "start", "--", "--hostname", host, "--port", port]
            : [
                npm,
                "run",
                "dev",
                "--",
                "--host",
                host,
                "--port",
                port,
                "--strictPort",
              ],
          {
            ...options,
            stdio: "pipe",
            detached: process.platform !== "win32",
          },
        );
        await expect
          .poll(
            async () => {
              try {
                return (await fetch(url)).status;
              } catch {
                return 0;
              }
            },
            { timeout: 30000 },
          )
          .toBe(200);
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(url);
        await expect(
          page.getByRole("heading", { name: "Export works" }),
        ).toHaveCSS("font-size", "30px");
        await expect(page.getByRole("heading")).toHaveCSS(
          "color",
          "rgb(22, 101, 52)",
        );
        await page.getByRole("button", { name: "Clicks 0" }).click();
        await expect(
          page.getByRole("button", { name: "Clicks 1" }),
        ).toBeVisible();
        expect(errors).toEqual([]);
      } finally {
        if (server?.pid) {
          if (process.platform === "win32")
            await promisify(execFile)(
              "taskkill",
              ["/PID", String(server.pid), "/T", "/F"],
              { windowsHide: true },
            ).catch(() => {});
          else process.kill(-server.pid, "SIGTERM");
        }
        if (
          path.dirname(directory) === path.resolve(tmpdir()) &&
          path.basename(directory).startsWith("s2r-export-")
        )
          await rm(directory, {
            recursive: true,
            force: true,
            maxRetries: 5,
            retryDelay: 200,
          });
      }
    });
  }
}
