import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import session from "express-session";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Database, PgSessionStore } from "../apps/api/src/db";
import type { createApp } from "../apps/api/src/app";

let db: Database;
let store: PgSessionStore;
let app: Awaited<ReturnType<typeof createApp>>;
let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "shot2react-privacy-"));
  vi.stubEnv("DATA_DIR", directory);
  vi.stubEnv("SESSION_SECRET", randomUUID());
  vi.stubEnv("LLM_PROVIDER", "fake");
  vi.stubEnv("LLM_API_KEY", "");
  vi.stubEnv("STORAGE_BUCKET", "");
  const database = await import("../apps/api/src/db");
  db = await database.createDatabase(true);
  store = new database.PgSessionStore(db);
  app = await (await import("../apps/api/src/app")).createApp(db);
}, 30_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.close();
  if (
    directory &&
    path.dirname(directory) === path.resolve(tmpdir()) &&
    path.basename(directory).startsWith("shot2react-privacy-")
  )
    await rm(directory, { recursive: true, force: true });
});

async function register() {
  const email = randomUUID() + "@example.test";
  const agent = request.agent(app);
  const { body } = await agent
    .post("/api/auth/register")
    .send({ name: "Account owner", email, password: "Test-password-123" })
    .expect(201);
  const { rows } = await db.query("SELECT sid FROM sessions WHERE user_id=$1", [
    body.id,
  ]);
  return { agent, email, id: body.id as string, sid: rows[0].sid as string };
}

it.each(["signed out", "expired", "active"])(
  "a late request can only extend the expiry of an active session (%s)",
  async (state) => {
    const { agent, id, sid } = await register();
    const expiry = new Date(Date.now() + 10 * 86400000);
    const stale = { userId: id, cookie: new session.Cookie() };
    stale.cookie.expires = expiry;
    if (state === "signed out")
      await agent.post("/api/auth/logout").send({}).expect(200);
    if (state === "expired")
      await db.query("UPDATE sessions SET expire=now() WHERE sid=$1", [sid]);
    if (state === "active")
      await db.query(
        `UPDATE sessions SET sess=sess || '{"newer":true}'::jsonb WHERE sid=$1`,
        [sid],
      );
    await new Promise<void>((resolve, reject) =>
      store.touch(sid, stale, (err) => (err ? reject(err) : resolve())),
    );
    const { rows } = await db.query(
      "SELECT sess, expire FROM sessions WHERE sid=$1 AND expire>now()",
      [sid],
    );
    if (state === "active") {
      expect(rows).toMatchObject([{ sess: { newer: true }, expire: expiry }]);
      await agent.get("/api/me").expect(200);
    } else expect(rows).toEqual([]);
  },
);

it("exports only the authenticated account, including all reference positions, history and feedback", async () => {
  await request(app).get("/api/me/export").expect(401);
  const owner = await register();
  const other = await register();
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  async function seed(user: typeof owner, title: string) {
    const { body: project } = await user.agent
      .post("/api/projects")
      .field("title", title)
      .attach("image", image, "primary.png")
      .attach("image", image, "second.png")
      .expect(201);
    const base = "/api/projects/" + project.id;
    await user.agent
      .post(base + "/generations")
      .send({ instruction: title, options: {} })
      .expect(200);
    const { body } = await user.agent.get(base).expect(200);
    const version = body.versions[0];
    await user.agent
      .post("/api/generations/" + version.id + "/feedback")
      .send({ rating: 1, comment: title })
      .expect(200);
    const { body: share } = await user.agent
      .post(base + "/shares")
      .send({ versionNo: 1 })
      .expect(201);
    return { project, version, share };
  }
  const { project, version, share } = await seed(owner, "My layout");
  const foreign = await seed(other, "Someone else's design");
  await db.query(
    "INSERT INTO generations(id,project_id,user_id,version_no,instruction,status,model) VALUES($1,$2,$3,2,'Canceled edit','canceled','sample-provider')",
    [randomUUID(), project.id, owner.id],
  );
  const exported = await owner.agent
    .get("/api/me/export")
    .query({ userId: other.id })
    .expect(200);
  expect(exported.headers["cache-control"]).toContain("no-store");
  expect(exported.body).toMatchObject({
    user: { id: owner.id, email: owner.email },
    projects: [
      {
        id: project.id,
        title: "My layout",
        screenshots: [
          { index: 0, width: 1, height: 1 },
          { index: 1, width: 1, height: 1 },
        ],
      },
    ],
    generations: [
      {
        id: version.id,
        project_id: project.id,
        instruction: "My layout",
        code: version.code,
      },
      { version_no: 2, status: "canceled", instruction: "Canceled edit" },
    ],
    feedback: [{ generation_id: version.id, comment: "My layout", rating: 1 }],
    shares: [{ generation_id: version.id, view_count: 0 }],
  });
  for (const secret of [
    owner.sid,
    share.token,
    other.email,
    foreign.project.id,
    foreign.version.id,
    "Someone else's design",
    "image_key",
    "google_id",
    "password_hash",
    "$argon2",
  ])
    expect(exported.text).not.toContain(secret);
  await other.agent
    .get("/api/projects/" + project.id + "/image?index=1")
    .expect(404);
  await owner.agent.post("/api/auth/logout").send({}).expect(200);
  await owner.agent.get("/api/me/export").expect(401);
}, 20_000);
