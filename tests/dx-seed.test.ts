import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let directory: string;
const password = randomUUID();

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "s2r-seed-"));
  vi.stubEnv("DATA_DIR", directory);
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("STORAGE_BUCKET", "");
  vi.stubEnv("LLM_PROVIDER", "fake");
  vi.stubEnv("LLM_API_KEY", "");
  vi.stubEnv("SESSION_SECRET", randomUUID());
});

afterEach(async () => {
  vi.unstubAllEnvs();
  if (
    directory &&
    path.dirname(directory) === path.resolve(tmpdir()) &&
    path.basename(directory).startsWith("s2r-seed-")
  )
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
});

function seed(overrides: NodeJS.ProcessEnv = {}) {
  return promisify(execFile)(
    process.execPath,
    ["--import", "tsx", "apps/api/src/seed.ts"],
    {
      env: {
        ...process.env,
        NODE_ENV: "development",
        SEED_PASSWORD: password,
        ...overrides,
      },
      windowsHide: true,
    },
  );
}

it.each([
  { DATABASE_URL: "postgresql://127.0.0.1:1/blocked" },
  { STORAGE_BUCKET: "blocked" },
  { LLM_API_KEY: "test-only" },
  { NODE_ENV: "production" },
  { SEED_PASSWORD: "" },
])(
  "rejects unsafe seed settings before opening storage %o",
  async (env) => {
    await expect(seed(env)).rejects.toMatchObject({
      stderr: expect.stringMatching(
        /local sample|Production requires|SEED_PASSWORD/,
      ),
    });
    expect(await readdir(directory)).toEqual([]);
  },
  30_000,
);

it("seeds a private project once and preserves edits and login on rerun", async () => {
  const { stdout, stderr } = await seed();
  expect(stdout + stderr).not.toContain(password);
  const { createDatabase } = await import("../apps/api/src/db");
  const { createApp } = await import("../apps/api/src/app");
  const credentials = { email: "sample@example.test", password };
  const open = async (rename?: string) => {
    const db = await createDatabase();
    try {
      const app = await createApp(db);
      const client = request.agent(app);
      await client.post("/api/auth/login").send(credentials).expect(200);
      const { body } = await client.get("/api/projects").expect(200);
      expect(body.projects).toHaveLength(1);
      const project = body.projects[0];
      expect(project.version_count).toEqual(1);
      await request(app).get(project.imageUrls[0]).expect(401);
      await client
        .get(project.imageUrls[0])
        .expect(200)
        .expect("Content-Type", /webp/);
      if (rename)
        await client
          .patch("/api/projects/" + project.id)
          .send({ title: rename })
          .expect(200);
      return project;
    } finally {
      await db.close();
    }
  };
  const original = await open("Edited");
  await seed({ SEED_PASSWORD: randomUUID() });
  expect(await open()).toMatchObject({ id: original.id, title: "Edited" });
  expect(await readdir(path.join(directory, "images"))).toHaveLength(1);
}, 120_000);
