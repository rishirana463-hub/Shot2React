import { test, expect } from "@playwright/test";
import { buildProjectZip } from "../../apps/web/src/export-zip";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import JSZip from "jszip";
import type { Version } from "@shot2react/shared";
test("downloaded JSX and TSX starters install, run Vite, and render styled React", async ({
  page,
}) => {
  test.setTimeout(240000);
  for (const typescript of [false, true]) {
    const directory = await mkdtemp(path.join(tmpdir(), "s2r-export-"));
    let server: ReturnType<typeof spawn> | undefined;
    try {
      const code = typescript
        ? 'export default function App(){const title:string="Export works";return <h1 className="text-3xl text-green-800">{title}</h1>}'
        : 'export default function App(){return <h1 className="text-3xl text-green-800">Export works</h1>}';
      const zip = await JSZip.loadAsync(
        await buildProjectZip(
          { code, options: { typescript, responsive: true } } as Version,
          "Export example",
        ).generateAsync({ type: "nodebuffer" }),
      );
      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const file = path.join(directory, entry.name);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, await entry.async("nodebuffer"));
      }
      const npm =
        process.env.npm_execpath ||
        path.join(
          path.dirname(process.execPath),
          "node_modules/npm/bin/npm-cli.js",
        );
      await promisify(execFile)(
        process.execPath,
        [npm, "install", "--no-audit", "--no-fund"],
        { cwd: directory, windowsHide: true, timeout: 120000 },
      );
      await promisify(execFile)(process.execPath, [npm, "run", "build"], {
        cwd: directory,
        windowsHide: true,
        timeout: 30000,
      });
      server = spawn(
        process.execPath,
        [
          npm,
          "run",
          "dev",
          "--",
          "--host",
          "127.0.0.1",
          "--port",
          "5193",
          "--strictPort",
        ],
        {
          cwd: directory,
          windowsHide: true,
          stdio: "pipe",
          detached: process.platform !== "win32",
        },
      );
      await expect
        .poll(
          async () => {
            try {
              return (await fetch("http://127.0.0.1:5193")).status;
            } catch {
              return 0;
            }
          },
          { timeout: 30000 },
        )
        .toBe(200);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("http://127.0.0.1:5193");
      await expect(
        page.getByRole("heading", { name: "Export works" }),
      ).toHaveCSS("font-size", "30px");
      await expect(page.getByRole("heading")).toHaveCSS(
        "color",
        "rgb(22, 101, 52)",
      );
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
  }
});
