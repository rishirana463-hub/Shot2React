import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
const directory = await mkdtemp(path.join(tmpdir(), "s2r-e2e-"));
Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "3013",
  WEB_ORIGIN: "http://127.0.0.1:5183",
  DATA_DIR: directory,
  LLM_PROVIDER: "fake",
  LLM_API_KEY: "",
  SESSION_SECRET: randomUUID() + randomUUID(),
  STORAGE_BUCKET: "",
});
const { createDatabase } = await import("../../apps/api/src/db");
const { createApp } = await import("../../apps/api/src/app");
const { createServer } = await import("vite");
const db = await createDatabase(true);
const api = (await createApp(db)).listen(3013, "127.0.0.1");
const web = await createServer({
  root: path.resolve("apps/web"),
  configFile: path.resolve("apps/web/vite.config.ts"),
  server: {
    host: "127.0.0.1",
    port: 5183,
    strictPort: true,
    proxy: { "/api": { target: "http://127.0.0.1:3013", changeOrigin: false } },
  },
});
await web.listen();
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await web.close();
    api.close();
    await db.close();
    if (
      path.dirname(directory) === path.resolve(tmpdir()) &&
      path.basename(directory).startsWith("s2r-e2e-")
    )
      await rm(directory, { recursive: true, force: true });
    process.exit(0);
  });
