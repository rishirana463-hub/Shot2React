import express from "express";
import type { Request, Response, NextFunction } from "express";
import session from "express-session";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import argon2 from "argon2";
import { randomUUID, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  createProject,
  generationReferences,
  references,
} from "./references.js";
import { Passport } from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { z } from "zod";
import pinoHttp from "pino-http";
import {
  credentials,
  registration,
  generationSchema,
  MAX_UPLOAD_BYTES,
} from "@shot2react/shared";
import { config, dataDir, root, estimatedCost } from "./config.js";
import { PgSessionStore, type Database } from "./db.js";
import { ApiError, owned, reserve, usage } from "./services.js";
import { getImage } from "./storage.js";
import { frame, sendFrame } from "./stream.js";
import { mediaLinks } from "./media-links.js";
import { reportFailure, type ErrorTracker } from "./telemetry.js";
import {
  describeGeminiError,
  InvalidGeneratedCode,
  previewDiagnostic,
} from "./model.js";
import { generate, RendererUnavailable, type GenerationEvent } from "./llm.js";
import { validateCode } from "./validator.js";
import { listProjects } from "./projects.js";
import {
  deleteAccount,
  deleteGenerations,
  drainStorageDeletions,
} from "./deletion.js";
import { accountExport } from "./account-export.js";
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}
const route =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
const titleSchema = z.object({ title: z.string().trim().min(1).max(100) });
// Standalone versions can predate today's safety checks. Keep their original
// source available to the owner without sending unchecked code to Sandpack.
function checkedPreview(code: string | null) {
  if (!code) return null;
  try {
    return validateCode(code);
  } catch {
    return null;
  }
}
function privateVersion(row: { files?: unknown; code: string | null }) {
  if (row.files) return row;
  const previewCode = checkedPreview(row.code);
  return previewCode === row.code ? row : { ...row, previewCode };
}
export const activeStreams = new Map<string, AbortController>();
export async function createApp(db: Database, track?: ErrorTracker) {
  const app = express();
  app.disable("x-powered-by");
  if (config.NODE_ENV === "production") app.set("trust proxy", 1);
  app.use(
    pinoHttp({
      genReqId(_req, res) {
        const id = randomUUID();
        res.setHeader("X-Request-ID", id);
        return id;
      },
      autoLogging: config.NODE_ENV !== "test",
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        "res.headers.set-cookie",
      ],
      serializers: {
        res: (response) => ({ statusCode: response.statusCode }),
        req: (r) => ({
          id: r.id,
          method: r.method,
          url: r.url
            ?.split("?")[0]
            .replace(/\/shares\/[^/?]+/, "/shares/[token]"),
        }),
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          formAction: ["'self'", "https://stackblitz.com/run"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "blob:", "data:"],
          connectSrc: [
            "'self'",
            "https://*.codesandbox.io",
            "https://sandpack-bundler.codesandbox.io",
            "wss://*.codesandbox.io",
          ],
          frameSrc: ["https://*.codesandbox.io"],
          workerSrc: ["'self'", "blob:"],
        },
      },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 300,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Try again in a minute.",
        },
      },
    }),
  );
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (origin === config.WEB_ORIGIN) {
      res.vary("Origin").set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
      });
      if (req.method === "OPTIONS") {
        res.set({
          "Access-Control-Allow-Methods": "GET, HEAD, POST, PATCH, DELETE",
          "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
        });
        return res.sendStatus(204);
      }
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (
        (origin && origin !== config.WEB_ORIGIN) ||
        req.get("sec-fetch-site") === "cross-site" ||
        (!origin && req.get("sec-fetch-site") === "same-site")
      )
        return next(
          new ApiError(403, "ORIGIN_REJECTED", "This request is not allowed."),
        );
      if (
        !req.is("application/json") &&
        !(
          req.method === "POST" &&
          req.path === "/api/projects" &&
          req.is("multipart/form-data")
        )
      )
        return next(
          new ApiError(415, "CONTENT_TYPE", "Send JSON or an image upload."),
        );
    }
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get(
    "/api/ready",
    route(async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        await db.query(
          "SELECT g.files, g.edit, i.position FROM generations g LEFT JOIN project_images i ON i.project_id=g.project_id LIMIT 0",
        );
        res.json({ ok: true });
      } catch {
        reportFailure(req, track, "readiness", 503);
        res.status(503).json({ ok: false });
      }
    }),
  );
  app.use(express.json({ limit: "120kb", inflate: false }));
  let secret = config.SESSION_SECRET;
  if (!secret) {
    await fs.mkdir(dataDir, { recursive: true });
    const f = path.join(dataDir, "session-secret");
    try {
      secret = await fs.readFile(f, "utf8");
    } catch {
      secret = randomBytes(48).toString("hex");
      await fs.writeFile(f, secret, { mode: 0o600 });
    }
  }
  const links = mediaLinks(secret);
  app.use(
    session({
      name: "s2r.sid",
      secret,
      store: new PgSessionStore(db),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: config.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 86400000,
      },
    }),
  );
  const logIn = async (req: Request, userId: string) => {
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.userId = userId;
    await new Promise<void>((resolve, reject) =>
      req.session.save((e) => (e ? reject(e) : resolve())),
    );
  };
  const googleEnabled = !!(
    config.GOOGLE_CLIENT_ID &&
    config.GOOGLE_CLIENT_SECRET &&
    config.GOOGLE_CALLBACK_URL
  );
  app.get("/api/config", (_req, res) =>
    res.json({
      provider: config.LLM_PROVIDER,
      hasApiKey: Boolean(config.LLM_API_KEY),
      googleEnabled,
      ...(process.env.SHOT2REACT_API === "vercel" && {
        uploadBudget: 4_000_000,
        highFidelity: false,
      }),
      dailyLimit: config.FREE_DAILY_LIMIT,
    }),
  );
  const authLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 30,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Please try again in 15 minutes.",
      },
    },
  });
  app.post(
    "/api/auth/register",
    authLimit,
    route(async (req, res) => {
      const body = registration.parse(req.body);
      const hash = await argon2.hash(body.password, { type: argon2.argon2id });
      const id = randomUUID();
      try {
        await db.query(
          "INSERT INTO users(id,email,password_hash,name) VALUES($1,$2,$3,$4)",
          [id, body.email, hash, body.name],
        );
      } catch (e: any) {
        if (e.code === "23505")
          throw new ApiError(
            409,
            "ACCOUNT_EXISTS",
            "An account with this email already exists. Sign in instead.",
          );
        throw e;
      }
      await logIn(req, id);
      res.status(201).json({ id, name: body.name, email: body.email });
    }),
  );
  // A fixed dummy hash keeps nonexistent-account password checks comparable.
  const dummyHash = await argon2.hash(randomBytes(32).toString("hex"));
  app.post(
    "/api/auth/login",
    authLimit,
    route(async (req, res) => {
      const body = credentials.parse(req.body);
      const r = await db.query("SELECT * FROM users WHERE email=$1", [
        body.email,
      ]);
      const u = r.rows[0];
      const valid = await argon2.verify(
        u?.password_hash || dummyHash,
        body.password,
      );
      if (!u || !u.password_hash || !valid)
        throw new ApiError(
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect.",
        );
      await logIn(req, u.id);
      res.json({ id: u.id, name: u.name, email: u.email });
    }),
  );
  app.post(
    "/api/auth/logout",
    authLimit,
    route(async (req, res) => {
      await new Promise<void>((resolve, reject) =>
        req.session.destroy((e) => (e ? reject(e) : resolve())),
      );
      res.clearCookie("s2r.sid").json({ ok: true });
    }),
  );
  if (googleEnabled) {
    const passport = new Passport();
    app.use(passport.initialize());
    passport.use(
      new GoogleStrategy(
        {
          clientID: config.GOOGLE_CLIENT_ID!,
          clientSecret: config.GOOGLE_CLIENT_SECRET!,
          callbackURL: config.GOOGLE_CALLBACK_URL!,
          state: true,
        },
        async (_access, _refresh, profile, done) => {
          try {
            const email = profile.emails
              ?.find((e) => e.verified)
              ?.value?.toLowerCase();
            if (!email) return done(null, false);
            let r = await db.query("SELECT * FROM users WHERE google_id=$1", [
              profile.id,
            ]);
            if (!r.rows[0]) {
              const existing = await db.query(
                "SELECT id FROM users WHERE email=$1",
                [email],
              );
              if (existing.rows[0]) return done(null, false);
              r = await db.query(
                "INSERT INTO users(id,email,name,google_id) VALUES($1,$2,$3,$4) RETURNING *",
                [
                  randomUUID(),
                  email,
                  profile.displayName || "Creator",
                  profile.id,
                ],
              );
            }
            done(null, r.rows[0]);
          } catch (e) {
            done(e as Error);
          }
        },
      ),
    );
    app.get(
      "/api/auth/google",
      authLimit,
      passport.authenticate("google", {
        scope: ["profile", "email"],
        session: false,
      }),
    );
    app.get(
      "/api/auth/google/callback",
      authLimit,
      passport.authenticate("google", {
        failureRedirect: "/login?error=google",
        session: false,
      }),
      route(async (req, res) => {
        await logIn(req, (req.user as any).id);
        res.redirect(config.WEB_ORIGIN + "/app");
      }),
    );
  } else
    app.get("/api/auth/google", authLimit, (_req, res) =>
      res.redirect("/login?error=google-unconfigured"),
    );
  const publicLimit = rateLimit({
    windowMs: 60000,
    limit: 60,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Try again in a minute.",
      },
    },
  });
  app.use("/api/public", (_req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    });
    next();
  });
  app.get(
    "/api/public/shares/:token",
    publicLimit,
    route(async (req, res) => {
      const r = await db.query(
        "SELECT s.id,p.title,g.code,g.options,g.created_at,g.version_no FROM shares s JOIN projects p ON p.id=s.project_id JOIN generations g ON g.id=s.generation_id WHERE s.token=$1 AND s.revoked_at IS NULL AND g.status='succeeded'",
        [req.params.token],
      );
      if (!r.rows[0])
        throw new ApiError(
          404,
          "NOT_FOUND",
          "This share is unavailable or has been revoked.",
        );
      const { title, created_at } = r.rows[0];
      const code = checkedPreview(r.rows[0].code);
      if (!code)
        throw new ApiError(
          410,
          "UNAVAILABLE",
          "This version cannot be previewed.",
        );
      await db.query("UPDATE shares SET view_count=view_count+1 WHERE id=$1", [
        r.rows[0].id,
      ]);
      res.json({ code, title, createdAt: created_at });
    }),
  );
  app.post(
    "/api/public/shares/:token/report",
    publicLimit,
    route(async (req, res) => {
      const { reason } = z
        .object({ reason: z.string().trim().min(5).max(1000) })
        .parse(req.body);
      const r = await db.query(
        "SELECT id FROM shares WHERE token=$1 AND revoked_at IS NULL",
        [req.params.token],
      );
      if (!r.rows[0]) throw new ApiError(404, "NOT_FOUND", "Share not found.");
      await db.query(
        "INSERT INTO reports(id,share_id,reason) VALUES($1,$2,$3)",
        [randomUUID(), r.rows[0].id, reason],
      );
      res.status(201).json({ ok: true });
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!req.session.userId)
      return next(
        new ApiError(401, "UNAUTHENTICATED", "Please sign in to continue."),
      );
    db.query("SELECT id FROM users WHERE id=$1", [req.session.userId])
      .then((r) =>
        r.rows[0]
          ? next()
          : next(new ApiError(401, "UNAUTHENTICATED", "Please sign in again.")),
      )
      .catch(next);
  });
  app.get(
    "/api/me",
    route(async (req, res) => {
      const r = await db.query("SELECT id,email,name FROM users WHERE id=$1", [
        req.session.userId!,
      ]);
      res.json({
        user: r.rows[0],
        usage: await usage(db, req.session.userId!),
      });
    }),
  );
  app.get(
    "/api/me/export",
    route(async (req, res) => {
      res
        .attachment("account.json")
        .json(await accountExport(db, req.session.userId!));
    }),
  );
  app.delete(
    "/api/me",
    route(async (req, res) => {
      const { confirmation } = z
        .object({ confirmation: z.literal("DELETE") })
        .parse(req.body);
      void confirmation;
      const projects = await db.query(
        "SELECT id,image_key FROM projects WHERE user_id=$1",
        [req.session.userId!],
      );
      for (const p of projects.rows) {
        activeStreams.get(p.id)?.abort();
      }
      const result = await deleteAccount(db, req.session.userId!);
      await new Promise<void>((resolve, reject) =>
        req.session.destroy((e) => (e ? reject(e) : resolve())),
      );
      res.clearCookie("s2r.sid").json({ ok: true, ...result });
    }),
  );
  app.get(
    "/api/projects",
    route(async (req, res) => {
      const page = await listProjects(
        db,
        req.session.userId!,
        req.query.q,
        req.query.cursor,
        req.query.sort,
      );
      res.json({
        ...page,
        projects: page.projects.map((project) => ({
          ...project,
          imageUrls: links.issue(req.session.userId!, project.id),
        })),
      });
    }),
  );
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 4,
      fields: 1,
      fieldSize: 1024,
      parts: 6,
    },
  });
  app.post(
    "/api/projects",
    upload.array("image", 4),
    route(async (req, res) => {
      if (!Array.isArray(req.files) || !req.files.length)
        throw new ApiError(400, "IMAGE_REQUIRED", "Choose a screenshot first.");
      const title = titleSchema.parse({
        title:
          req.body.title ||
          req.files[0].originalname.replace(/\.[^.]+$/, "") ||
          "Untitled project",
      }).title;
      res
        .status(201)
        .json(await createProject(db, req.session.userId!, title, req.files));
    }),
  );
  app.get(
    "/api/projects/:id",
    route(async (req, res) => {
      const p = await owned(db, req.session.userId, req.params.id!);
      const versions = await db.query(
        "SELECT g.*,f.rating,f.comment FROM generations g LEFT JOIN feedback f ON f.generation_id=g.id AND f.user_id=g.user_id WHERE project_id=$1 AND status='succeeded' ORDER BY version_no DESC",
        [p.id],
      );
      const shares = await db.query(
        "SELECT s.id,s.token,s.revoked_at,g.version_no FROM shares s JOIN generations g ON g.id=s.generation_id WHERE s.project_id=$1 ORDER BY s.created_at DESC",
        [p.id],
      );
      const { image_key, user_id, ...safe } = p;
      const extra = await references(db, p.id);
      res.json({
        ...safe,
        imageUrls: links.issue(req.session.userId!, p.id, extra.length + 1),
        references: extra.map(({ width, height }) => ({ width, height })),
        versions: versions.rows.map(privateVersion),
        shares: shares.rows,
      });
    }),
  );
  app.get(
    ["/api/projects/:id/image", "/api/projects/:id/references/:index"],
    route(async (req, res) => {
      const p = await owned(db, req.session.userId, req.params.id!);
      const index = z.coerce
        .number()
        .int()
        .min(0)
        .max(3)
        .parse(req.params.index ?? req.query.index ?? 0);
      if (req.params.index !== undefined)
        links.verify(req.session.userId!, p.id, index, req.query);
      const key = index
        ? (await references(db, p.id))[index - 1]?.image_key
        : p.image_key;
      if (!key) throw new ApiError(404, "NOT_FOUND", "Reference not found.");
      res
        .set("Cache-Control", "private, no-store")
        .type("webp")
        .send(await getImage(key));
    }),
  );
  app.patch(
    "/api/projects/:id",
    route(async (req, res) => {
      const p = await owned(db, req.session.userId, req.params.id!);
      const { title } = titleSchema.parse(req.body);
      await db.query(
        "UPDATE projects SET title=$1,updated_at=now() WHERE id=$2",
        [title, p.id],
      );
      res.json({ ok: true });
    }),
  );
  app.delete(
    "/api/projects/:id",
    route(async (req, res) => {
      const p = await owned(db, req.session.userId, req.params.id!);
      activeStreams.get(p.id)?.abort();
      await db.transaction(async (tx) => {
        await deleteGenerations(tx, req.session.userId!, p.id);
        await tx.query(
          "INSERT INTO storage_deletions(image_key) SELECT image_key FROM project_images WHERE project_id=$1 ON CONFLICT DO NOTHING",
          [p.id],
        );
        await tx.query(
          "INSERT INTO storage_deletions(image_key) VALUES($1) ON CONFLICT DO NOTHING",
          [p.image_key],
        );
        await tx.query("DELETE FROM projects WHERE id=$1 AND user_id=$2", [
          p.id,
          req.session.userId,
        ]);
      });
      const pending = await drainStorageDeletions(db);
      res.json({ ok: true, storageCleanupPending: pending > 0 });
    }),
  );
  app.get(
    "/api/projects/:id/generations/:versionNo",
    route(async (req, res) => {
      await owned(db, req.session.userId, req.params.id!);
      const n = z.coerce.number().int().positive().parse(req.params.versionNo);
      const r = await db.query(
        "SELECT * FROM generations WHERE project_id=$1 AND version_no=$2 AND status='succeeded'",
        [req.params.id!, n],
      );
      if (!r.rows[0])
        throw new ApiError(404, "NOT_FOUND", "Version not found.");
      res.json(privateVersion(r.rows[0]));
    }),
  );
  app.patch(
    "/api/projects/:id/generations/:versionNo",
    route(async (req, res) => {
      const version = z.coerce
        .number()
        .positive()
        .int()
        .parse(req.params.versionNo);
      const { name } = z
        .object({ name: z.string().trim().max(80) })
        .parse(req.body);
      const result = await db.query(
        "UPDATE generations SET name=$1 WHERE project_id=$2 AND user_id=$3 AND version_no=$4 AND status='succeeded' RETURNING name",
        [name || null, req.params.id, req.session.userId, version],
      );
      if (!result.rows.length)
        throw new ApiError(404, "NOT_FOUND", "Version not found.");
      res.json(result.rows[0]);
    }),
  );
  app.post(
    "/api/projects/:id/restore",
    route(async (req, res) => {
      const { versionNo } = z
        .object({ versionNo: z.number().int().positive() })
        .parse(req.body);
      await db.transaction(async (tx) => {
        await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          req.session.userId,
        ]);
        await tx.query("SELECT id FROM quota_lock WHERE id=1 FOR UPDATE");
        await owned(tx, req.session.userId, req.params.id!);
        const running = await tx.query(
          "SELECT id FROM generations WHERE project_id=$1 AND status='streaming'",
          [req.params.id!],
        );
        if (running.rows.length)
          throw new ApiError(
            409,
            "GENERATION_IN_PROGRESS",
            "Wait for generation to finish before restoring.",
          );
        const old = await tx.query(
          "SELECT * FROM generations WHERE project_id=$1 AND version_no=$2 AND status='succeeded'",
          [req.params.id!, versionNo],
        );
        if (!old.rows[0])
          throw new ApiError(404, "NOT_FOUND", "Version not found.");
        const max = await tx.query(
          "SELECT max(version_no)+1 AS n FROM generations WHERE project_id=$1",
          [req.params.id!],
        );
        const v = old.rows[0];
        await tx.query(
          "INSERT INTO generations(id,project_id,user_id,version_no,base_version_no,instruction,options,code,status,model,files,analysis,visual_score) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'succeeded','restore',$9,$10,$11)",
          [
            randomUUID(),
            req.params.id!,
            req.session.userId,
            max.rows[0].n,
            versionNo,
            `Restored version ${versionNo}`,
            JSON.stringify(v.options),
            v.code,
            v.files,
            v.analysis,
            v.visual_score,
          ],
        );
        await tx.query("UPDATE projects SET updated_at=now() WHERE id=$1", [
          req.params.id!,
        ]);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/projects/:id/generations",
    rateLimit({
      windowMs: 60000,
      limit: 12,
      message: {
        error: {
          code: "RATE_LIMITED",
          message: "Too many generations. Try again in a minute.",
        },
      },
    }),
    route(async (req, res) => {
      const input = generationSchema.parse(req.body);
      await owned(db, req.session.userId, req.params.id!);
      const extra = await references(db, req.params.id!);
      if (input.region && input.region.index > extra.length)
        throw new ApiError(
          400,
          "INVALID_REGION",
          "Choose a reference in this project.",
        );
      const reserved = await reserve(
        db,
        req.session.userId!,
        req.params.id!,
        input,
        z.string().uuid().optional().parse(req.get("Idempotency-Key")),
      );
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "private, no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      const closed = () => res.destroyed || res.writableEnded;
      if (!closed()) res.flushHeaders();
      const finish = (event: string, data: unknown) => {
        if (!closed()) res.end(frame(event, data));
      };
      if (reserved.replay) {
        return finish("done", {
          id: reserved.id,
          code: reserved.code,
          versionNo: reserved.versionNo,
        });
      }
      const controller = new AbortController();
      const send = (event: string, data: unknown) =>
        sendFrame(res, controller.signal, event, data);
      activeStreams.set(req.params.id!, controller);
      const started = Date.now();
      let completed = false,
        timedOut = false,
        watchdog: ReturnType<typeof setTimeout>;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 240_000);
      const resetWatchdog = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 90_000);
      };
      resetWatchdog();
      const heartbeat = setInterval(() => {
        if (!closed() && !res.writableNeedDrain) res.write(": heartbeat\n\n");
      }, 10000);
      res.on("close", () => {
        if (!completed) controller.abort();
      });
      let promptTokens: number | null = null;
      let completionTokens: number | null = null;
      let fallbackModel: string | undefined;
      let stage = "Loading references";
      // A mixed-model run cannot be priced using only the primary rates.
      const cost = () =>
        fallbackModel || promptTokens === null || completionTokens === null
          ? null
          : estimatedCost(promptTokens, completionTokens);
      try {
        if (closed()) controller.abort();
        await send("start", { versionNo: reserved.versionNo });
        const referenceInput = await generationReferences(
          reserved.project.image_key,
          extra,
          input,
        );
        let raw = "";
        let artifact:
          Extract<GenerationEvent, { type: "artifact" }> | undefined;
        await send("reset", {});
        for await (const event of generate({
          ...referenceInput,
          currentCode: reserved.base?.code,
          currentFiles: reserved.base?.files,
          // References are immutable within this project. Never accept a cache
          // supplied in the request, or borrow another version's edited tokens.
          analysis:
            reserved.base?.model === config.LLM_MODEL &&
            !reserved.base.edit?.region
              ? (reserved.base.analysis ?? undefined)
              : undefined,
          options: input.options,
          signal: controller.signal,
        })) {
          resetWatchdog();
          switch (event.type) {
            case "delta":
              raw += event.text;
              if (Buffer.byteLength(raw) > 120 * 1024)
                throw new Error("Generated component is too large.");
              await send("delta", { text: event.text });
              break;
            case "stage":
              stage = event.text;
              if (event.fallbackModel) fallbackModel = event.fallbackModel;
              if (event.retryStatus)
                req.log.warn(
                  { stage, status: event.retryStatus, fallback: !!fallbackModel },
                  "Retrying Gemini request",
                );
              await send("stage", { text: event.text });
              break;
            case "usage":
              promptTokens = event.promptTokens;
              completionTokens = event.completionTokens;
              break;
            case "artifact":
              artifact = event;
              break;
          }
        }
        const code = validateCode(raw);
        controller.signal.throwIfAborted();
        await db.transaction(async (tx) => {
          controller.signal.throwIfAborted();
          const saved = await tx.query(
            "UPDATE generations SET code=$1,status='succeeded',prompt_tokens=$2,completion_tokens=$3,latency_ms=$4,files=$6,analysis=$7,visual_score=$8,estimated_usd=$9,edit=$10,model=COALESCE($11,model) WHERE id=$5 AND status='streaming' RETURNING id",
            [
              code,
              promptTokens,
              completionTokens,
              Date.now() - started,
              reserved.id,
              artifact?.files ?? null,
              artifact ? { ...artifact.analysis, ...input.tokens } : null,
              artifact?.score ?? null,
              cost(),
              input.region || input.tokens
                ? { region: input.region, tokens: input.tokens }
                : null,
              fallbackModel,
            ],
          );
          if (!saved.rows.length)
            throw new Error("Generation reservation expired.");
          await tx.query("UPDATE projects SET updated_at=now() WHERE id=$1", [
            req.params.id!,
          ]);
        });
        completed = true;
        finish("done", {
          id: reserved.id,
          code,
          warnings: artifact?.warnings
            ? previewDiagnostic(artifact.warnings)
            : undefined,
          versionNo: reserved.versionNo,
        });
      } catch (error) {
        const canceled = controller.signal.aborted && !timedOut;
        const failure =
          !canceled && !timedOut && config.LLM_PROVIDER === "gemini"
            ? describeGeminiError(error)
            : undefined;
        const failureCode = timedOut
          ? "TIMEOUT"
          : canceled
            ? "CANCELED"
            : error instanceof RendererUnavailable
              ? "RENDERER_UNAVAILABLE"
              : (failure?.code ?? "GENERATION_FAILED");
        if (!canceled)
          reportFailure(
            req,
            track,
            "generation",
            timedOut ? 504 : (failure?.status ?? 500),
            failureCode,
          );
        await db.query(
          "UPDATE generations SET status=$1,error_code=$2,prompt_tokens=$5,completion_tokens=$6,estimated_usd=$7,model=COALESCE($8,model) WHERE id=$3 AND status=$4",
          [
            canceled ? "canceled" : "failed",
            failureCode,
            reserved.id,
            "streaming",
            promptTokens,
            completionTokens,
            cost(),
            fallbackModel,
          ],
        );
        finish("error", {
          code: failureCode,
          details:
            failureCode === "GENERATION_INVALID_CODE" &&
            error instanceof InvalidGeneratedCode
              ? previewDiagnostic(error.message)
              : undefined,
          message: canceled
            ? "Generation canceled. No credit used."
            : timedOut
              ? "The AI took too long. Please retry. No credit used."
              : error instanceof RendererUnavailable
                ? error.message
                : failure
                  ? failure.message + " No credit used."
                  : "Generation could not complete. Please retry. No credit used.",
        });
      } finally {
        req.log.info(
          {
            generationId: reserved.id,
            stage,
            fallback: !!fallbackModel,
            promptTokens,
            completionTokens,
            estimatedUsd: cost(),
            completed,
            durationMs: Date.now() - started,
          },
          "Generation usage",
        );
        clearTimeout(timeout);
        clearTimeout(watchdog!);
        clearInterval(heartbeat);
        if (activeStreams.get(req.params.id!) === controller)
          activeStreams.delete(req.params.id!);
        if (!closed()) res.end();
      }
    }),
  );
  app.post(
    "/api/generations/:id/feedback",
    route(async (req, res) => {
      const body = z
        .object({
          rating: z.union([z.literal(1), z.literal(-1)]),
          comment: z.string().max(1000).default(""),
        })
        .parse(req.body);
      const r = await db.query(
        "SELECT id FROM generations WHERE id=$1 AND user_id=$2 AND status='succeeded'",
        [req.params.id!, req.session.userId],
      );
      if (!r.rows[0])
        throw new ApiError(404, "NOT_FOUND", "Version not found.");
      await db.query(
        "INSERT INTO feedback(generation_id,user_id,rating,comment) VALUES($1,$2,$3,$4) ON CONFLICT(generation_id,user_id) DO UPDATE SET rating=$3,comment=$4",
        [req.params.id!, req.session.userId, body.rating, body.comment],
      );
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/projects/:id/shares",
    route(async (req, res) => {
      await owned(db, req.session.userId, req.params.id!);
      const { versionNo } = z
        .object({ versionNo: z.number().int().positive() })
        .parse(req.body);
      const v = await db.query(
        "SELECT id FROM generations WHERE project_id=$1 AND version_no=$2 AND status='succeeded'",
        [req.params.id!, versionNo],
      );
      if (!v.rows[0])
        throw new ApiError(404, "NOT_FOUND", "Version not found.");
      const id = randomUUID(),
        token = randomBytes(16).toString("base64url");
      await db.query(
        "INSERT INTO shares(id,project_id,generation_id,token) VALUES($1,$2,$3,$4)",
        [id, req.params.id!, v.rows[0].id, token],
      );
      res.status(201).json({ id, token, version_no: versionNo });
    }),
  );
  app.delete(
    "/api/shares/:id",
    route(async (req, res) => {
      const r = await db.query(
        "UPDATE shares SET revoked_at=now() WHERE id=$1 AND project_id IN (SELECT id FROM projects WHERE user_id=$2) RETURNING id",
        [req.params.id!, req.session.userId],
      );
      if (!r.rows.length)
        throw new ApiError(404, "NOT_FOUND", "Share not found.");
      res.json({ ok: true });
    }),
  );
  app.use("/api", (_req, _res, next) =>
    next(new ApiError(404, "NOT_FOUND", "Not found.")),
  );
  if (config.NODE_ENV === "production") {
    app.use(express.static(path.join(root, "apps/web/dist")));
    app.get("*", (_req, res) =>
      res.sendFile(path.join(root, "apps/web/dist/index.html")),
    );
  }
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return res.end();
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: err.issues[0].message },
      });
    if (err instanceof multer.MulterError)
      return res.status(400).json({
        error: {
          code: "UPLOAD_ERROR",
          message: "Upload up to four images, 5 MB or smaller each.",
        },
      });
    if (!(err instanceof ApiError)) {
      const status = [400, 413, 415].includes(err.status)
        ? Number(err.status)
        : 500;
      if (status === 500) reportFailure(req, track, "request", status);
      return res.status(status).json({
        error: {
          code: status === 500 ? "INTERNAL_ERROR" : "INVALID_BODY",
          message:
            status === 500
              ? "Something went wrong. Please try again."
              : "Check the request format and size.",
          requestId: req.id,
        },
      });
    }
    res.status(err.status).json({
      error: {
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
        message: err.message,
      },
    });
  });
  return app;
}
