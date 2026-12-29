import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import request from "supertest";
import pg from "pg";
import EmbeddedPostgres from "embedded-postgres";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { once } from "node:events";
import type { Database } from "../apps/api/src/db";
import { SSEParser } from "@shot2react/shared";

// Always use real PostgreSQL: PGlite serializes connections, masking row-lock bugs.
describe("Project and generation API (real PostgreSQL)", () => {
  let embedded: EmbeddedPostgres | undefined;
  let admin: pg.Pool;
  let db: Database;
  let otherDb: Database;
  let createApp: (typeof import("../apps/api/src/app"))["createApp"];
  let config: (typeof import("../apps/api/src/config"))["config"];
  let cleanup: (typeof import("../apps/api/src/cleanup"))["cleanup"];
  let app: Awaited<ReturnType<typeof createApp>>;
  let secondApp: typeof app;
  let directory: string;
  const schema = "s2r_test_" + randomUUID().replaceAll("-", "");
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const body = {
    instruction: "",
    options: { typescript: false, responsive: true },
  };

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "shot2react-tests-"));
    process.env.DATA_DIR = path.join(directory, "files");
    process.env.NODE_ENV = "test";
    process.env.SESSION_SECRET = randomUUID() + randomUUID();
    process.env.LLM_PROVIDER = "fake";
    process.env.LLM_API_KEY = "";
    process.env.STORAGE_BUCKET = "";
    process.env.FREE_DAILY_LIMIT = "4";
    process.env.GLOBAL_DAILY_GENERATION_CAP = "1000";
    let url = process.env.TEST_DATABASE_URL;
    if (!url) {
      const portFinder = net.createServer().listen(0, "127.0.0.1");
      await once(portFinder, "listening");
      const port = (portFinder.address() as net.AddressInfo).port;
      await new Promise<void>((resolve) => portFinder.close(() => resolve()));
      const password = randomUUID();
      embedded = new EmbeddedPostgres({
        databaseDir: path.join(directory, "postgres"),
        user: "postgres",
        password,
        port,
        persistent: true,
        initdbFlags: ["--encoding=UTF8", "--locale=C"],
        postgresFlags: ["-h", "127.0.0.1"],
        onLog: () => {},
        onError: () => {},
      });
      await embedded.initialise();
      await embedded.start();
      url = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
    }
    admin = new pg.Pool({ connectionString: url });
    await admin.query(`CREATE SCHEMA ${schema}`);
    const scopedUrl = new URL(url);
    scopedUrl.searchParams.set("options", `-c search_path=${schema}`);
    scopedUrl.searchParams.set("schema", schema);
    for (let i = 0; i < 2; i++)
      await promisify(execFile)(
        process.execPath,
        [path.resolve("apps/api/release.mjs")],
        {
          env: { ...process.env, DATABASE_URL: scopedUrl.toString() },
          windowsHide: true,
        },
      );
    const { createDatabase } = await import("../apps/api/src/db");
    ({ config } = await import("../apps/api/src/config"));
    ({ createApp } = await import("../apps/api/src/app"));
    ({ cleanup } = await import("../apps/api/src/cleanup"));
    db = await createDatabase(false, scopedUrl.toString());
    otherDb = await createDatabase(false, scopedUrl.toString());
    app = await createApp(db);
    secondApp = await createApp(otherDb);
  }, 120_000);
  beforeEach(async () => {
    app = await createApp(db);
    secondApp = await createApp(otherDb);
  });

  afterAll(async () => {
    await db?.close();
    await otherDb?.close();
    // Only this suite's generated schema; never touch the caller's existing tables.
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
    await embedded?.stop();
    // This exact temporary directory was created by this suite, not the app's .data.
    if (
      directory &&
      path.dirname(directory) === path.resolve(tmpdir()) &&
      path.basename(directory).startsWith("shot2react-tests-")
    ) {
      await rm(directory, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  }, 30_000);

  async function account() {
    const email = randomUUID() + "@example.test";
    const response = await request(app)
      .post("/api/auth/register")
      .send({ name: "Test Creator", email, password: "test-password-123" })
      .expect(201);
    const cookie = response.headers["set-cookie"][0].split(";")[0];
    return { id: response.body.id as string, cookie };
  }
  it.each([
    [401, "GEMINI_AUTH", /API key/i],
    [400, "GEMINI_AUTH", /API key/i],
    [404, "GEMINI_MODEL", /model.*unavailable/i],
    [429, "GEMINI_RATE_LIMIT", /retry in 17 seconds/i],
    [200, "GEMINI_RESPONSE", /invalid.*response/i],
  ] as const)(
    "returns a sanitized Gemini failure for HTTP %i and releases the credit",
    async (status, code, message) => {
      const track = vi.fn();
      app = await createApp(db, track);
      const user = await account();
      const item = await project(user.cookie);
      const before = {
        LLM_PROVIDER: config.LLM_PROVIDER,
        LLM_API_KEY: config.LLM_API_KEY,
      };
      const marker = "private-test-only-value";
      const mock = vi.fn(async () =>
        Response.json(
          status === 200
            ? {
                candidates: [
                  {
                    finishReason: "STOP",
                    content: { parts: [{ text: marker }] },
                  },
                ],
              }
            : {
                error: {
                  code: status,
                  message: marker,
                  details:
                    status === 429
                      ? [
                          {
                            "@type": "type.googleapis.com/google.rpc.RetryInfo",
                            retryDelay: "16.5s",
                          },
                        ]
                      : status === 400
                        ? [{ reason: "API_KEY_INVALID" }]
                        : [],
                },
              },
          { status },
        ),
      );
      vi.stubGlobal("fetch", mock);
      try {
        Object.assign(config, { LLM_PROVIDER: "gemini", LLM_API_KEY: marker });
        const response = await request(app)
          .post("/api/projects/" + item.id + "/generations")
          .set("Cookie", user.cookie)
          .send(body)
          .expect(200);
        const failure = frames(response.text).find(
          (event) => event.event === "error",
        );
        expect(failure?.data).toMatchObject({
          code,
          message: expect.stringMatching(message),
        });
        expect(response.text).not.toContain(marker);
        expect(track).toHaveBeenCalledWith(
          expect.objectContaining({
            reason: code,
            status: status === 200 ? 502 : status,
          }),
        );
        expect(JSON.stringify(track.mock.calls)).not.toContain(marker);
        expect(mock).toHaveBeenCalledTimes(1);
        const me = await request(app).get("/api/me").set("Cookie", user.cookie);
        expect(me.body.usage.used).toBe(0);
      } finally {
        Object.assign(config, before);
        vi.unstubAllGlobals();
      }
    },
  );
  it("returns the final preview diagnostic without secrets or charging the user", async () => {
    const user = await account();
    const item = await project(user.cookie);
    const before = {
      LLM_PROVIDER: config.LLM_PROVIDER,
      LLM_API_KEY: config.LLM_API_KEY,
    };
    const marker = "private-test-only-value";
    const { InvalidGeneratedCode } = await import("../apps/api/src/model");
    const spy = vi
      .spyOn(await import("../apps/api/src/llm"), "generate")
      .mockImplementationOnce(async function* () {
        yield { type: "stage", text: "Checking code" };
        throw new InvalidGeneratedCode(
          "App.tsx:3:9 TS2304: Cannot find name 'Title'. " + marker,
        );
      });
    try {
      Object.assign(config, { LLM_PROVIDER: "gemini", LLM_API_KEY: marker });
      const response = await request(app)
        .post("/api/projects/" + item.id + "/generations")
        .set("Cookie", user.cookie)
        .send(body)
        .expect(200);
      const failure = frames(response.text).find(
        (event) => event.event === "error",
      );
      expect(failure?.data).toMatchObject({
        code: "GENERATION_INVALID_CODE",
        details: expect.stringContaining("TS2304: Cannot find name 'Title'."),
      });
      expect(response.text).not.toContain(marker);
      const me = await request(app).get("/api/me").set("Cookie", user.cookie);
      expect(me.body.usage.used).toBe(0);
    } finally {
      spy.mockRestore();
      Object.assign(config, before);
    }
  });
  it("saves the validated source files and analysis across immutable restores", async () => {
    const user = await account();
    const p = await project(user.cookie);
    const provider = await import("../apps/api/src/llm");
    const code = "export default function App(){return <main>Card</main>}";
    const files = { "App.jsx": code };
    const analysis = {
      colors: ["#123456"],
      fonts: ["Georgia"],
      layoutTree: [],
      sections: [],
      spacingScale: [],
      radii: [],
      shadows: [],
      icons: [],
      copy: [],
      interactiveElements: [],
      breakpoints: [],
    };
    const spy = vi
      .spyOn(provider, "generate")
      .mockImplementationOnce(async function* () {
        yield {
          type: "stage" as const,
          text: "Checking layout",
          retryStatus: 503,
          fallbackModel: "gemini-3.1-flash-lite",
        };
        yield {
          type: "usage" as const,
          promptTokens: 100,
          completionTokens: 200,
        };
        yield { type: "artifact" as const, files, analysis, score: 0.81 };
        yield { type: "delta" as const, text: code };
      });
    try {
      const result = await request(app)
        .post(`/api/projects/${p.id}/generations`)
        .set("Cookie", user.cookie)
        .send({ options: { fidelity: "high" } })
        .expect(200);
      expect(frames(result.text).some((f) => f.event === "stage")).toBe(true);
      const accountAfterRetry = await request(app)
        .get("/api/me")
        .set("Cookie", user.cookie);
      expect(accountAfterRetry.body.usage.used).toBe(1);
      await request(app)
        .post(`/api/projects/${p.id}/restore`)
        .set("Cookie", user.cookie)
        .send({ versionNo: 1 })
        .expect(200);
      const { versions } = (
        await request(app)
          .get(`/api/projects/${p.id}`)
          .set("Cookie", user.cookie)
      ).body;
      expect(versions).toHaveLength(2);
      for (const v of versions)
        expect(v).toMatchObject({
          files,
          analysis,
          visual_score: 0.81,
          options: { fidelity: "high" },
        });
      expect(versions[1]).toMatchObject({
        model: "gemini-3.1-flash-lite",
        estimated_usd: null,
        prompt_tokens: 100,
        completion_tokens: 200,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps additional pages private, forwards a bounded crop and tokens, and labels without modifying source", async () => {
    const user = await account(),
      stranger = await account();
    const file = await (
      await import("sharp")
    )
      .default({
        create: { width: 100, height: 80, channels: 3, background: "blue" },
      })
      .png()
      .toBuffer();
    const { body: p } = await request(app)
      .post("/api/projects")
      .set("Cookie", user.cookie)
      .attach("image", image, "screen.png")
      .attach("image", file, "open.png")
      .expect(201);
    const url = "/api/projects/" + p.id;
    const detail = await request(app)
      .get(url)
      .set("Cookie", user.cookie)
      .expect(200);
    expect(detail.body.references).toEqual([{ width: 100, height: 80 }]);
    await request(app)
      .get(url + "/image?index=1")
      .set("Cookie", stranger.cookie)
      .expect(404);
    await request(app)
      .get(url + "/image?index=2")
      .set("Cookie", user.cookie)
      .expect(404);
    await request(app)
      .get(url + "/image?index=1")
      .set("Cookie", user.cookie)
      .expect(200);
    const region = { x: 0.25, y: 0, width: 0.5, height: 0.5, index: 1 };
    const tokens = { colors: ["#124578"], fonts: ["Georgia"] };
    await request(app)
      .post(url + "/generations")
      .set("Cookie", user.cookie)
      .send({ region })
      .expect(400);
    const id = await seed(user.id, p.id, 1, "succeeded");
    const code = "export default function App(){return <main>Example</main>}";
    await db.query("UPDATE generations SET code=$1 WHERE id=$2", [code, id]);
    await request(app)
      .patch(url + "/generations/1")
      .set("Cookie", stranger.cookie)
      .send({ name: "private" })
      .expect(404);
    await request(app)
      .patch(url + "/generations/1")
      .set("Cookie", user.cookie)
      .send({ name: "First draft", code: "altered" })
      .expect(200);
    expect(
      (
        await request(app)
          .get(url + "/generations/1")
          .set("Cookie", user.cookie)
      ).body,
    ).toMatchObject({ code, name: "First draft" });
    const input = {
      instruction: "Make the button round",
      baseVersionNo: 1,
      region,
      tokens,
    };
    await request(app)
      .post(url + "/generations")
      .set("Cookie", user.cookie)
      .send({ ...input, region: { ...region, x: 0.9 } })
      .expect(400);
    await request(app)
      .post(url + "/generations")
      .set("Cookie", user.cookie)
      .send({ ...input, region: { ...region, index: 2 } })
      .expect(400);
    const provider = await import("../apps/api/src/llm");
    const spy = vi
      .spyOn(provider, "generate")
      .mockImplementationOnce(async function* () {
        yield { type: "delta" as const, text: code };
      });
    try {
      await request(app)
        .post(url + "/generations")
        .set("Cookie", user.cookie)
        .send(input)
        .expect(200);
      const [sent] = spy.mock.calls[0];
      expect(sent.references).toHaveLength(1);
      expect(
        await (await import("sharp")).default(sent.regionImage).metadata(),
      ).toMatchObject({ width: 50, height: 40 });
      expect(sent.instruction).toContain("#124578");
      expect(sent.instruction).toContain("Georgia");
      expect(sent.instruction).toContain("Make the button round");
    } finally {
      spy.mockRestore();
    }
    const keys = (
      await db.query(
        "SELECT image_key FROM project_images WHERE project_id=$1",
        [p.id],
      )
    ).rows;
    await request(app)
      .delete(url)
      .set("Cookie", user.cookie)
      .send({})
      .expect(200);
    const { getImage } = await import("../apps/api/src/storage");
    await expect(getImage(keys[0].image_key)).rejects.toThrow();
  }, 15000);

  it("rejects cross-user access to every resource-scoped route", async () => {
    const owner = await account(),
      stranger = await account(),
      p = await project(owner.cookie);
    const generation = await seed(owner.id, p.id, 1, "succeeded");
    const share = (
      await request(app)
        .post(`/api/projects/${p.id}/shares`)
        .set("Cookie", owner.cookie)
        .send({ versionNo: 1 })
        .expect(201)
    ).body;
    const routes: [string, string, object?][] = [
      ["get", `/projects/${p.id}`],
      ["get", `/projects/${p.id}/image`],
      ["patch", `/projects/${p.id}`, { title: "Intrusion" }],
      ["delete", `/projects/${p.id}`, {}],
      ["get", `/projects/${p.id}/generations/1`],
      ["post", `/projects/${p.id}/generations`, body],
      ["post", `/projects/${p.id}/restore`, { versionNo: 1 }],
      ["post", `/projects/${p.id}/shares`, { versionNo: 1 }],
      ["delete", `/shares/${share.id}`, {}],
      ["post", `/generations/${generation}/feedback`, { rating: 1 }],
    ];
    for (const [method, url, payload] of routes) {
      const r = (request(app) as any)
        [method]("/api" + url)
        .set("Cookie", stranger.cookie);
      if (payload) r.send(payload);
      await r.expect(404);
    }
    expect(
      (await request(app).get("/api/projects").set("Cookie", stranger.cookie))
        .body.projects,
    ).toEqual([]);
    expect(
      (
        await request(app)
          .get("/api/me")
          .query({ userId: owner.id })
          .set("Cookie", stranger.cookie)
      ).body.user.id,
    ).toBe(stranger.id);
    await request(app)
      .delete("/api/me")
      .set("Cookie", stranger.cookie)
      .send({ confirmation: "DELETE", userId: owner.id })
      .expect(200);
    await request(app)
      .get(`/api/projects/${p.id}`)
      .set("Cookie", owner.cookie)
      .expect(200);
  });
  it("pins public shares, limits their payload, stores reports, and conceals revocation", async () => {
    const user = await account(),
      p = await project(user.cookie);
    const id = await seed(user.id, p.id, 1, "succeeded");
    const code =
      "export default function App() {\n  return <main>Pinned version</main>;\n}";
    await db.query("UPDATE generations SET code=$1 WHERE id=$2", [code, id]);
    const share = (
      await request(app)
        .post(`/api/projects/${p.id}/shares`)
        .set("Cookie", user.cookie)
        .send({ versionNo: 1 })
        .expect(201)
    ).body;
    expect(Buffer.from(share.token, "base64url")).toHaveLength(16);
    const before = (
      await request(app).get(`/api/public/shares/${share.token}`).expect(200)
    ).body;
    expect(Object.keys(before).sort()).toEqual(["code", "createdAt", "title"]);
    expect(before.code).toBe(code);
    await seed(user.id, p.id, 2, "succeeded");
    expect(
      (await request(app).get(`/api/public/shares/${share.token}`)).body,
    ).toEqual(before);
    await request(app)
      .post(`/api/public/shares/${share.token}/report`)
      .send({ reason: "Misleading content" })
      .expect(201);
    expect(
      (await db.query("SELECT id FROM reports WHERE share_id=$1", [share.id]))
        .rows,
    ).toHaveLength(1);
    await request(app)
      .delete(`/api/shares/${share.id}`)
      .set("Cookie", user.cookie)
      .send({})
      .expect(200);
    const revoked = await request(app)
      .get(`/api/public/shares/${share.token}`)
      .expect(404);
    const unknown = await request(app)
      .get("/api/public/shares/unknown")
      .expect(404);
    expect(revoked.body).toEqual(unknown.body);
    expect(revoked.headers["cache-control"]).toBe("no-store");
  });
  it("restores immutably and changes one rating per generation and user", async () => {
    const user = await account(),
      p = await project(user.cookie),
      id = await seed(user.id, p.id, 1, "succeeded");
    await db.query(
      "UPDATE generations SET options=$1,instruction=$2 WHERE id=$3",
      [
        JSON.stringify({ typescript: true, responsive: false }),
        "Original instructions",
        id,
      ],
    );
    for (const rating of [1, -1])
      await request(app)
        .post(`/api/generations/${id}/feedback`)
        .set("Cookie", user.cookie)
        .send({ rating, comment: "Updated opinion" })
        .expect(200);
    expect(
      (await db.query("SELECT * FROM feedback WHERE generation_id=$1", [id]))
        .rows,
    ).toMatchObject([{ rating: -1, comment: "Updated opinion" }]);
    await request(app)
      .post(`/api/projects/${p.id}/restore`)
      .set("Cookie", user.cookie)
      .send({ versionNo: 1 })
      .expect(200);
    const versions = (
      await request(app).get(`/api/projects/${p.id}`).set("Cookie", user.cookie)
    ).body.versions;
    expect(versions).toHaveLength(2);
    expect(versions[0].code).toBe(versions[1].code);
    expect(versions[0]).toMatchObject({
      version_no: 2,
      options: { typescript: true, responsive: false },
    });
    expect(versions[1].instruction).toBe("Original instructions");
    expect(
      (await request(app).get("/api/me").set("Cookie", user.cookie)).body.usage
        .used,
    ).toBe(1);
  });
  it("deletes every account record before storage and retries failed object deletion", async () => {
    const user = await account(),
      p = await project(user.cookie),
      id = await seed(user.id, p.id, 1, "succeeded");
    const share = (
      await request(app)
        .post(`/api/projects/${p.id}/shares`)
        .set("Cookie", user.cookie)
        .send({ versionNo: 1 })
    ).body;
    await request(app)
      .post(`/api/public/shares/${share.token}/report`)
      .send({ reason: "Test report" });
    await request(app)
      .post(`/api/generations/${id}/feedback`)
      .set("Cookie", user.cookie)
      .send({ rating: 1 });
    const key = (
      await db.query("SELECT image_key FROM projects WHERE id=$1", [p.id])
    ).rows[0].image_key;
    const storage = await import("../apps/api/src/storage");
    const spy = vi
      .spyOn(storage, "deleteImage")
      .mockImplementationOnce(async () => {
        expect(
          (await db.query("SELECT id FROM users WHERE id=$1", [user.id])).rows,
        ).toHaveLength(0);
        throw new Error("Storage unavailable");
      });
    try {
      expect(
        (
          await request(app)
            .delete("/api/me")
            .set("Cookie", user.cookie)
            .send({ confirmation: "DELETE" })
            .expect(200)
        ).body.storageCleanupPending,
      ).toBe(true);
    } finally {
      spy.mockRestore();
    }
    for (const [table, column, value] of [
      ["projects", "user_id", user.id],
      ["generations", "user_id", user.id],
      ["shares", "id", share.id],
      ["reports", "share_id", share.id],
      ["feedback", "generation_id", id],
      ["sessions", "user_id", user.id],
    ])
      expect(
        (await db.query(`SELECT * FROM ${table} WHERE ${column}=$1`, [value]))
          .rows,
      ).toHaveLength(0);
    await cleanup(db);
    expect(
      (
        await db.query("SELECT * FROM storage_deletions WHERE image_key=$1", [
          key,
        ])
      ).rows,
    ).toHaveLength(0);
    await expect(storage.getImage(key)).rejects.toThrow();
    await request(app).get("/api/me").set("Cookie", user.cookie).expect(401);
  });
  it("enforces auth and public IP rate limits and rejects foreign origins", async () => {
    for (let i = 0; i < 30; i++)
      await request(app).post("/api/auth/login").send({}).expect(400);
    await request(app).post("/api/auth/register").send({}).expect(429);
    for (let i = 0; i < 60; i++)
      await request(app).get("/api/public/shares/unknown").expect(404);
    await request(app)
      .post("/api/public/shares/unknown/report")
      .send({ reason: "Test report" })
      .expect(429);
    await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://untrusted.example")
      .send({})
      .expect(403);
  });
  async function project(cookie: string, title = "Test project") {
    return (
      await request(app)
        .post("/api/projects")
        .set("Cookie", cookie)
        .attach("image", image, "screenshot.png")
        .field("title", title)
        .expect(201)
    ).body;
  }
  function frames(text: string) {
    return new SSEParser().push(text);
  }
  it("rejects disguised, corrupt and oversized image uploads", async () => {
    const user = await account();
    for (const bytes of [
      Buffer.from("not an image"),
      image.subarray(0, 12),
      Buffer.alloc(5 * 1024 * 1024 + 1),
    ]) {
      const result = await request(app)
        .post("/api/projects")
        .set("Cookie", user.cookie)
        .attach("image", bytes, "looks-valid.png");
      expect([400, 413]).toContain(result.status);
    }
    expect(
      (await request(app).get("/api/projects").set("Cookie", user.cookie)).body
        .projects,
    ).toHaveLength(0);
  });
  it.each([
    ["compile", "SyntaxError: Unexpected token at /App.tsx:3:1"],
    ["runtime", "ReferenceError: MissingCard is not defined at /App.tsx:2:5"],
  ])(
    "FR-11: a %s error repair reuses the iteration pipeline and preserves the original version",
    async (_kind, errorText) => {
      const user = await account();
      const p = await project(user.cookie);
      const originalCode =
        "export default function App(){return <MissingCard/>}";
      const originalId = await seed(user.id, p.id, 1, "succeeded");
      await db.query("UPDATE generations SET code=$1,options=$2 WHERE id=$3", [
        originalCode,
        JSON.stringify({ typescript: true, responsive: false }),
        originalId,
      ]);
      const provider = await import("../apps/api/src/llm");
      const fixedCode =
        "export default function App(){return <main>Fixed card</main>}";
      const generate = vi
        .spyOn(provider, "generate")
        .mockImplementationOnce(async function* () {
          yield { type: "delta" as const, text: fixedCode };
        });
      const instruction = "Fix this preview error: " + errorText;
      try {
        const response = await request(app)
          .post(`/api/projects/${p.id}/generations`)
          .set("Cookie", user.cookie)
          .send({
            instruction,
            baseVersionNo: 1,
            options: { typescript: true, responsive: false },
          })
          .expect(200);
        const done = frames(response.text).find((e) => e.event === "done");
        expect(done?.data.versionNo).toBe(2);
        expect(done?.data.code).toContain("Fixed card");
        expect(generate).toHaveBeenCalledOnce();
        expect(generate.mock.calls[0][0]).toMatchObject({
          instruction,
          currentCode: originalCode,
          options: { typescript: true, responsive: false },
        });
        expect(Buffer.isBuffer(generate.mock.calls[0][0].image)).toBe(true);
        const saved = (
          await request(app)
            .get(`/api/projects/${p.id}`)
            .set("Cookie", user.cookie)
        ).body.versions;
        expect(saved).toHaveLength(2);
        expect(saved[0]).toMatchObject({
          version_no: 2,
          base_version_no: 1,
          instruction,
          status: "succeeded",
        });
        expect(saved[1]).toMatchObject({
          id: originalId,
          version_no: 1,
          code: originalCode,
        });
        expect(
          (await request(app).get("/api/me").set("Cookie", user.cookie)).body
            .usage.used,
        ).toBe(2);
      } finally {
        generate.mockRestore();
      }
    },
  );
  async function seed(
    userId: string,
    projectId: string,
    version: number,
    status: string,
    createdAt = new Date(),
  ) {
    const id = randomUUID();
    await db.query(
      "INSERT INTO generations(id,project_id,user_id,version_no,status,model,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [id, projectId, userId, version, status, "test", createdAt],
    );
    return id;
  }

  it("reuses only the selected project's matching full-reference analysis", async () => {
    const user = await account();
    const a = await project(user.cookie),
      b = await project(user.cookie);
    const id = await seed(
      user.id,
      a.id,
      1,
      "succeeded",
      new Date(Date.now() - 86_400_000),
    );
    const analysis = {
      layoutTree: [{ id: "header", parent: "", layout: "grid" }],
      sections: ["header"],
      colors: ["#abcdef"],
      fonts: ["Arial"],
      spacingScale: [],
      radii: [],
      shadows: [],
      icons: [],
      copy: [],
      interactiveElements: [],
      breakpoints: [],
    };
    await db.query("UPDATE generations SET analysis=$1,model=$2 WHERE id=$3", [
      analysis,
      config.LLM_MODEL,
      id,
    ]);
    const provider = await import("../apps/api/src/llm");
    const spy = vi
      .spyOn(provider, "generate")
      .mockImplementation(async function* () {
        yield {
          type: "delta" as const,
          text: "export default function App(){return <main/>}",
        };
      });
    const run = (projectId: string, baseVersionNo?: number) =>
      request(app)
        .post(`/api/projects/${projectId}/generations`)
        .set("Cookie", user.cookie)
        .send({ ...body, baseVersionNo, analysis: { unsafe: true } })
        .expect(200);
    try {
      await run(a.id, 1);
      await run(b.id);
      await db.query("UPDATE generations SET model='previous' WHERE id=$1", [
        id,
      ]);
      await run(a.id, 1);
      await db.query("UPDATE generations SET model=$1,edit=$2 WHERE id=$3", [
        config.LLM_MODEL,
        { region: { index: 1 } },
        id,
      ]);
      await run(a.id, 1);
      expect(spy.mock.calls.map(([input]) => input.analysis)).toEqual([
        analysis,
        undefined,
        undefined,
        undefined,
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps today's credits spent after deleting a project, excluding restores, old and failed attempts", async () => {
    const user = await account();
    const p = await project(user.cookie);
    const next = await project(user.cookie);
    for (let i = 1; i <= 4; i++) await seed(user.id, p.id, i, "succeeded");
    await seed(
      user.id,
      p.id,
      5,
      "succeeded",
      new Date(Date.now() - 86_400_000),
    );
    await seed(user.id, p.id, 6, "failed");
    await request(app)
      .post(`/api/projects/${p.id}/restore`)
      .set("Cookie", user.cookie)
      .send({ versionNo: 1 })
      .expect(200);
    await request(app)
      .delete(`/api/projects/${p.id}`)
      .set("Cookie", user.cookie)
      .send({})
      .expect(200);
    const me = await request(secondApp)
      .get("/api/me")
      .set("Cookie", user.cookie);
    expect(me.body.usage.used).toBe(4);
    const blocked = await request(secondApp)
      .post(`/api/projects/${next.id}/generations`)
      .set("Cookie", user.cookie)
      .send(body)
      .expect(429);
    expect(blocked.body.error.code).toBe("QUOTA_EXCEEDED");
  });

  it("preserves the global cap after project and account deletion until the next UTC day", async () => {
    const user = await account(),
      other = await account();
    const first = await project(user.cookie),
      second = await project(user.cookie);
    const next = await project(other.cookie);
    const cap = config.GLOBAL_DAILY_GENERATION_CAP;
    // Use a separate UTC day from the other tests in this shared schema.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + 2 * 86_400_000));
    try {
      config.GLOBAL_DAILY_GENERATION_CAP = 2;
      await seed(user.id, first.id, 1, "succeeded");
      await seed(user.id, second.id, 1, "succeeded");
      await request(app)
        .delete(`/api/projects/${first.id}`)
        .set("Cookie", user.cookie)
        .send({})
        .expect(200);
      await request(app)
        .delete("/api/me")
        .set("Cookie", user.cookie)
        .send({ confirmation: "DELETE" })
        .expect(200);
      const generate = () =>
        request(secondApp)
          .post(`/api/projects/${next.id}/generations`)
          .set("Cookie", other.cookie)
          .send(body);
      const blocked = await generate().expect(503);
      expect(blocked.body.error.code).toBe("LLM_UNAVAILABLE");
      expect(
        (
          await db.query("SELECT user_id FROM deleted_usage WHERE user_id=$1", [
            user.id,
          ])
        ).rows,
      ).toHaveLength(0);
      vi.setSystemTime(new Date(Date.now() + 86_400_000));
      const allowed = await generate().expect(200);
      expect(frames(allowed.text).some((f) => f.event === "done")).toBe(true);
      await cleanup(db);
      expect(
        (await db.query("SELECT * FROM deleted_usage WHERE user_id IS NULL"))
          .rows,
      ).toHaveLength(0);
    } finally {
      config.GLOBAL_DAILY_GENERATION_CAP = cap;
      vi.useRealTimers();
    }
  });

  it("replays a completed request across instances at quota and rejects reusing a key for different input", async () => {
    const user = await account(),
      stranger = await account();
    const p = await project(user.cookie);
    const key = randomUUID();
    const url = `/api/projects/${p.id}/generations`;
    const generate = (instance: typeof app, cookie: string, input: object) =>
      request(instance)
        .post(url)
        .set("Cookie", cookie)
        .set("Idempotency-Key", key)
        .send(input);
    const first = await generate(app, user.cookie, body).expect(200);
    const done = frames(first.text).find((f) => f.event === "done");
    expect(done?.data.versionNo).toBe(1);
    for (let i = 2; i <= 4; i++) await seed(user.id, p.id, i, "succeeded");
    const replay = await generate(secondApp, user.cookie, {
      options: { responsive: true },
    }).expect(200);
    expect(frames(replay.text).find((f) => f.event === "done")).toEqual(done);
    await generate(secondApp, stranger.cookie, body).expect(404);
    const conflict = await generate(secondApp, user.cookie, {
      ...body,
      instruction: "Add a footer",
    }).expect(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(
      (await db.query("SELECT id FROM generations WHERE project_id=$1", [p.id]))
        .rows,
    ).toHaveLength(4);
    const independent = await project(stranger.cookie);
    const result = await request(secondApp)
      .post(`/api/projects/${independent.id}/generations`)
      .set("Cookie", stranger.cookie)
      .set("Idempotency-Key", key)
      .send(body)
      .expect(200);
    const other = frames(result.text).find((f) => f.event === "done");
    expect(other?.data.versionNo).toBe(1);
    expect(other?.data.id).not.toBe(done!.data.id);
  }, 15_000);

  it("serializes idempotency keys across projects and API instances", async () => {
    const user = await account();
    const projects = [await project(user.cookie), await project(user.cookie)];
    const key = randomUUID();
    const generate = (index: number, idempotencyKey: string) =>
      request(index ? secondApp : app)
        .post(`/api/projects/${projects[index].id}/generations`)
        .set("Cookie", user.cookie)
        .set("Idempotency-Key", idempotencyKey)
        .send(body);
    const results = await Promise.all([generate(0, key), generate(1, key)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    await generate(0, "malformed").expect(400);
    const me = await request(app).get("/api/me").set("Cookie", user.cookie);
    expect(me.body.usage.used).toBe(1);
  });

  it("rejects an in-flight retry and allows the same request to recover after cancellation", async () => {
    const user = await account(),
      p = await project(user.cookie);
    const { reserve } = await import("../apps/api/src/services");
    const key = randomUUID();
    const pending = await reserve(db, user.id, p.id, body, key);
    const retry = () =>
      request(secondApp)
        .post(`/api/projects/${p.id}/generations`)
        .set("Cookie", user.cookie)
        .set("Idempotency-Key", key)
        .send(body);
    const blocked = await retry().expect(409);
    expect(blocked.body.error.code).toBe("GENERATION_IN_PROGRESS");
    await db.query("UPDATE generations SET status='canceled' WHERE id=$1", [
      pending.id,
    ]);
    const result = await retry().expect(200);
    expect(
      frames(result.text).find((f) => f.event === "done")?.data.versionNo,
    ).toBe(2);
    const me = await request(app).get("/api/me").set("Cookie", user.cookie);
    expect(me.body.usage.used).toBe(1);
  });

  it("N parallel generation requests across two API instances yield exactly limit completed generations", async () => {
    const user = await account();
    const limit = config.FREE_DAILY_LIMIT;
    const N = 10;
    const projects = await Promise.all(
      Array.from({ length: N }, (_, i) =>
        project(user.cookie, `Parallel ${i}`),
      ),
    );
    const responses = await Promise.all(
      projects.map((p, i) =>
        request(i % 2 ? secondApp : app)
          .post(`/api/projects/${p.id}/generations`)
          .set("Cookie", user.cookie)
          .send(body),
      ),
    );
    const succeeded = responses.filter(
      (r) => r.status === 200 && frames(r.text).some((e) => e.event === "done"),
    );
    expect(
      succeeded,
      JSON.stringify(
        responses.map((r) => ({
          status: r.status,
          events: frames(r.text || "")
            .filter((e) => ["done", "error"].includes(e.event))
            .map((e) => ({ event: e.event, message: e.data.message })),
          error: r.body?.error,
        })),
      ),
    ).toHaveLength(limit);
    expect(
      responses.filter(
        (r) => r.status === 429 && r.body.error.code === "QUOTA_EXCEEDED",
      ),
    ).toHaveLength(N - limit);
    expect(
      responses
        .filter((r) => r.status === 200)
        .every((r) => !frames(r.text).some((e) => e.event === "error")),
    ).toBe(true);
    const rows = await db.query(
      "SELECT status FROM generations WHERE user_id=$1",
      [user.id],
    );
    expect(rows.rows).toHaveLength(limit);
    expect(rows.rows.every((r) => r.status === "succeeded")).toBe(true);
    const me = await request(app)
      .get("/api/me")
      .set("Cookie", user.cookie)
      .expect(200);
    expect(me.body.usage).toMatchObject({ used: limit, limit });
    expect(me.body.usage.resetsAt).toMatch(/T00:00:00\.000Z$/);
    expect(
      responses.find((r) => r.status === 429)!.body.error.details.resetsAt,
    ).toBe(me.body.usage.resetsAt);
  }, 30_000);

  it("reservation really waits for a locked user row", async () => {
    const user = await account();
    const p = await project(user.cookie);
    let release!: () => void;
    let locked!: () => void;
    const acquired = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const lock = otherDb.transaction(async (tx) => {
      await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [user.id]);
      locked();
      await gate;
    });
    await acquired;
    const { reserve } = await import("../apps/api/src/services");
    const pending = reserve(db, user.id, p.id, body);
    try {
      await expect
        .poll(
          async () =>
            (
              await admin.query(
                "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query='SELECT id FROM users WHERE id=$1 FOR UPDATE'",
              )
            ).rows[0].n,
        )
        .toBeGreaterThan(0);
      expect(
        (
          await db.query("SELECT id FROM generations WHERE user_id=$1", [
            user.id,
          ])
        ).rows,
      ).toHaveLength(0);
    } finally {
      release();
      await lock;
    }
    const reserved = await pending;
    await db.query("UPDATE generations SET status='canceled' WHERE id=$1", [
      reserved.id,
    ]);
  });

  it("counts only streaming and succeeded rows in the current UTC day and expires stale reservations", async () => {
    const user = await account();
    const p = await project(user.cookie);
    const now = new Date();
    const stale = await seed(
      user.id,
      p.id,
      1,
      "streaming",
      new Date(+now - 6 * 60_000),
    );
    const fresh = await seed(user.id, p.id, 2, "streaming");
    await seed(user.id, p.id, 3, "succeeded");
    await seed(user.id, p.id, 4, "failed");
    await seed(user.id, p.id, 5, "canceled");
    await seed(user.id, p.id, 6, "succeeded", new Date(+now - 86400000));
    const midnight = new Date(now);
    midnight.setUTCHours(0, 0, 0, 0);
    const staleIsToday = +now - 6 * 60_000 >= +midnight;
    expect(
      (await request(app).get("/api/me").set("Cookie", user.cookie)).body.usage
        .used,
    ).toBe(staleIsToday ? 3 : 2);
    await cleanup(db);
    expect(
      (
        await db.query(
          "SELECT status,error_code FROM generations WHERE id=$1",
          [stale],
        )
      ).rows[0],
    ).toEqual({ status: "failed", error_code: "STALE" });
    expect(
      (await db.query("SELECT status FROM generations WHERE id=$1", [fresh]))
        .rows[0].status,
    ).toBe("streaming");
    expect(
      (await request(app).get("/api/me").set("Cookie", user.cookie)).body.usage
        .used,
    ).toBe(2);
  });

  it("failed and disconnected generations release quota and do not save versions", async () => {
    const user = await account();
    const p = await project(user.cookie);
    const { deleteImage } = await import("../apps/api/src/storage");
    const key = (
      await db.query("SELECT image_key FROM projects WHERE id=$1", [p.id])
    ).rows[0].image_key;
    await deleteImage(key);
    const failed = await request(app)
      .post(`/api/projects/${p.id}/generations`)
      .set("Cookie", user.cookie)
      .send(body)
      .expect(200);
    expect(frames(failed.text).some((e) => e.event === "error")).toBe(true);
    expect(
      (await request(app).get("/api/me").set("Cookie", user.cookie)).body.usage
        .used,
    ).toBe(0);

    const cancelProject = await project(user.cookie);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const controller = new AbortController();
    try {
      const port = (server.address() as net.AddressInfo).port;
      const res = await fetch(
        `http://127.0.0.1:${port}/api/projects/${cancelProject.id}/generations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: user.cookie },
          body: JSON.stringify(body),
          signal: controller.signal,
        },
      );
      const reader = res.body!.getReader();
      await reader.read();
      controller.abort();
      await reader.cancel().catch(() => {});
      await expect
        .poll(
          async () =>
            (
              await db.query(
                "SELECT status FROM generations WHERE project_id=$1",
                [cancelProject.id],
              )
            ).rows[0]?.status,
        )
        .toBe("canceled");
      expect(
        (await request(app).get("/api/me").set("Cookie", user.cookie)).body
          .usage.used,
      ).toBe(0);
      expect(
        (
          await request(app)
            .get(`/api/projects/${cancelProject.id}`)
            .set("Cookie", user.cookie)
        ).body.versions,
      ).toHaveLength(0);
    } finally {
      controller.abort();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("paginates tied timestamps without losing projects and treats search wildcards literally", async () => {
    const user = await account();
    const now = new Date();
    for (let i = 0; i < 32; i++)
      await db.query(
        "INSERT INTO projects(id,user_id,title,image_key,image_width,image_height,updated_at) VALUES($1,$2,$3,$4,1,1,$5)",
        [
          randomUUID(),
          user.id,
          i === 0 ? "100%_done" : "Other title",
          "unused.webp",
          now,
        ],
      );
    const first = await request(app)
      .get("/api/projects")
      .set("Cookie", user.cookie)
      .expect(200);
    const second = await request(app)
      .get("/api/projects")
      .query({ cursor: first.body.nextCursor })
      .set("Cookie", user.cookie)
      .expect(200);
    expect(first.body.projects).toHaveLength(30);
    expect(second.body.projects).toHaveLength(2);
    expect(
      new Set(
        [...first.body.projects, ...second.body.projects].map((p) => p.id),
      ).size,
    ).toBe(32);
    expect(second.body.nextCursor).toBeNull();
    const alphabetical = await request(app)
      .get("/api/projects")
      .query({ sort: "name" })
      .set("Cookie", user.cookie)
      .expect(200);
    const more = await request(app)
      .get("/api/projects")
      .query({ sort: "name", cursor: alphabetical.body.nextCursor })
      .set("Cookie", user.cookie)
      .expect(200);
    expect(alphabetical.body.projects[0].title).toBe("100%_done");
    expect(
      new Set(
        [...alphabetical.body.projects, ...more.body.projects].map((p) => p.id),
      ).size,
    ).toBe(32);
    await request(app)
      .get("/api/projects")
      .query({ sort: "name", cursor: first.body.nextCursor })
      .set("Cookie", user.cookie)
      .expect(400);
    expect(
      (
        await request(app)
          .get("/api/projects")
          .query({ q: "%_" })
          .set("Cookie", user.cookie)
      ).body.projects,
    ).toHaveLength(1);
    await request(app)
      .get("/api/projects")
      .query({ cursor: "broken" })
      .set("Cookie", user.cookie)
      .expect(400);
  });

  it("automatically lists uploaded and generated projects with private thumbnails; supports rename, literal search, and cascade delete", async () => {
    const user = await account();
    const other = await account();
    const p = await project(user.cookie, "Design 100%_complete");
    const list = await request(app)
      .get("/api/projects")
      .set("Cookie", user.cookie)
      .expect(200);
    expect(list.body.projects).toHaveLength(1);
    expect(list.body.projects[0]).toMatchObject({
      id: p.id,
      title: "Design 100%_complete",
      version_count: 0,
    });
    await request(app)
      .get(`/api/projects/${p.id}/image`)
      .set("Cookie", user.cookie)
      .expect("Content-Type", /image\/webp/)
      .expect(200);
    await request(app)
      .get(`/api/projects/${p.id}/image`)
      .set("Cookie", other.cookie)
      .expect(404);
    const result = await request(app)
      .post(`/api/projects/${p.id}/generations`)
      .set("Cookie", user.cookie)
      .send(body)
      .expect(200);
    expect(frames(result.text).some((e) => e.event === "done")).toBe(true);
    const generated = await request(app)
      .get("/api/projects")
      .set("Cookie", user.cookie);
    expect(generated.body.projects[0].version_count).toBe(1);
    await request(app)
      .patch(`/api/projects/${p.id}`)
      .set("Cookie", other.cookie)
      .send({ title: "No" })
      .expect(404);
    await request(app)
      .patch(`/api/projects/${p.id}`)
      .set("Cookie", user.cookie)
      .send({ title: "Dashboard 100%_ready" })
      .expect(200);
    expect(
      (
        await request(app)
          .get("/api/projects")
          .query({ q: "100%_" })
          .set("Cookie", user.cookie)
      ).body.projects,
    ).toHaveLength(1);
    expect(
      (
        await request(app)
          .get("/api/projects")
          .query({ q: "DESIGN" })
          .set("Cookie", user.cookie)
      ).body.projects,
    ).toHaveLength(0);
    await request(app)
      .delete(`/api/projects/${p.id}`)
      .set("Cookie", other.cookie)
      .send({})
      .expect(404);
    await request(app)
      .delete(`/api/projects/${p.id}`)
      .set("Cookie", user.cookie)
      .send({})
      .expect(200);
    expect(
      (await request(app).get("/api/projects").set("Cookie", user.cookie)).body
        .projects,
    ).toHaveLength(0);
    expect(
      (await db.query("SELECT id FROM generations WHERE project_id=$1", [p.id]))
        .rows,
    ).toHaveLength(0);
    await request(app)
      .get(`/api/projects/${p.id}/image`)
      .set("Cookie", user.cookie)
      .expect(404);
  }, 15_000);
});
