import { test, expect, vi, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import sharp from "sharp";
import type { Database } from "../apps/api/src/db";

let directory: string;
let app: Awaited<ReturnType<typeof import("../apps/api/src/app").createApp>>;
let db: Database;
const track = vi.fn();

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "s2r-http-"));
  Object.assign(process.env, {
    DATA_DIR: directory,
    STORAGE_BUCKET: "",
    LLM_API_KEY: "",
    LLM_PROVIDER: "fake",
    SESSION_SECRET: randomUUID() + randomUUID(),
    NODE_ENV: "test",
  });
  const { createDatabase } = await import("../apps/api/src/db");
  const { createApp } = await import("../apps/api/src/app");
  db = await createDatabase(true);
  app = await createApp(db, track);
}, 60000);
afterAll(async () => {
  await db?.close();
  if (
    directory &&
    path.dirname(directory) === path.resolve(tmpdir()) &&
    path.basename(directory).startsWith("s2r-http-")
  )
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
});

test("liveness stays independent from readiness and error tracking never exposes internals", async () => {
  const health = await request(app)
    .get("/api/health")
    .set("X-Request-ID", "untrusted")
    .expect(200);
  expect(health.headers["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  await request(app).get("/api/ready").expect(200);
  const failed = vi
    .spyOn(db, "query")
    .mockRejectedValueOnce(
      Object.assign(new Error("sensitive detail"), { code: "internal value" }),
    );
  track.mockRejectedValueOnce(new Error("offline"));
  const res = await request(app).get("/api/ready?token=secret").expect(503);
  failed.mockRestore();
  expect(res.body).toEqual({ ok: false });
  expect(track.mock.calls).toEqual([
    [
      {
        requestId: res.headers["x-request-id"],
        category: "readiness",
        status: 503,
      },
    ],
  ]);
  expect(res.headers["x-request-id"]).not.toBe(health.headers["x-request-id"]);
  await request(app).get("/api/health").expect(200);
});

test("cross-site forms, foreign origins and same-site sibling writes are denied", async () => {
  for (const headers of [
    { Origin: "https://foreign.example" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ] as Record<string, string>[])
    await request(app)
      .post("/api/auth/login")
      .set(headers)
      .send({})
      .expect(403);
  const { config } = await import("../apps/api/src/config");
  const preflight = await request(app)
    .options("/api/projects")
    .set("Origin", config.WEB_ORIGIN)
    .expect(204);
  expect(preflight.headers["access-control-allow-origin"]).toBe(
    config.WEB_ORIGIN,
  );
  expect(preflight.headers["access-control-allow-headers"]).toMatch(
    /idempotency-key/i,
  );
  const result = await request(app)
    .options("/api/projects")
    .set("Origin", "https://foreign.example");
  expect(result.headers["access-control-allow-origin"]).toBeUndefined();
});

test("unexpected errors carry only a support ID and a generic response", async () => {
  const failed = vi
    .spyOn(db, "query")
    .mockRejectedValueOnce(
      Object.assign(new Error("secret detail"), { code: "db_metadata" }),
    );
  const res = await request(app).get("/api/public/shares/hidden").expect(500);
  failed.mockRestore();
  expect(res.body.error).toMatchObject({
    code: "INTERNAL_ERROR",
    requestId: res.headers["x-request-id"],
  });
  expect(JSON.stringify(res.body)).not.toMatch(/secret|db_metadata/);
  expect(track).toHaveBeenLastCalledWith({
    category: "request",
    status: 500,
    requestId: res.headers["x-request-id"],
  });
});

test("private, signed references expire, are bound to the owner and contain no EXIF", async () => {
  const owner = request.agent(app),
    other = request.agent(app);
  for (const browser of [owner, other]) {
    const auth = await browser
      .post("/api/auth/register")
      .send({
        name: "Creator",
        email: randomUUID() + "@example.test",
        password: randomUUID(),
      })
      .expect(201);
    expect(auth.headers["set-cookie"][0]).toMatch(/HttpOnly; SameSite=Lax/);
  }
  const file = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "red" },
  })
    .withExif({ IFD0: { Artist: "private" } })
    .jpeg()
    .toBuffer();
  expect((await sharp(file).metadata()).exif).toBeDefined();
  const project = await owner
    .post("/api/projects")
    .attach("image", file, "first.jpg")
    .attach("image", file, "second.jpg")
    .expect(201);
  const url = "/api/projects/" + project.body.id;
  const { body } = await owner.get(url).expect(200);
  const { body: list } = await owner.get("/api/projects").expect(200);
  expect(body.imageUrls).toHaveLength(2);
  await owner.get(list.projects[0].imageUrls[0]).expect(200);
  const [first, second] = body.imageUrls as string[];
  const result = await owner
    .get(first)
    .expect(200)
    .expect("Content-Type", /webp/);
  expect((await sharp(result.body).metadata()).exif).toBeUndefined();
  await owner.get(second).expect(200);
  await request(app).get(first).expect(401);
  await other.get(first).expect(404);
  await owner.get(first.replace("/references/0", "/references/1")).expect(403);
  await owner.get(first + "x").expect(403);
  await owner.get(first.split("?")[0]).expect(403);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 20 * 60000);
  try {
    await owner.get(first).expect(403);
  } finally {
    clock.mockRestore();
  }
  await owner.get(first).expect(200);
  const legacy = "export default function App(){return <iframe/>}";
  const id = randomUUID();
  await db.query(
    "INSERT INTO generations(id,project_id,user_id,version_no,code,status,model) SELECT $1,id,user_id,1,$2,'succeeded','legacy' FROM projects WHERE id=$3",
    [id, legacy, project.body.id],
  );
  const token = randomUUID();
  await db.query(
    "INSERT INTO shares(id,project_id,generation_id,token) VALUES ($1,$2,$3,$4)",
    [randomUUID(), project.body.id, id, token],
  );
  const detail = await owner.get(url).expect(200);
  expect(detail.body.versions[0]).toMatchObject({
    code: legacy,
    previewCode: null,
  });
  await request(app)
    .get("/api/public/shares/" + token)
    .expect(410);
});
