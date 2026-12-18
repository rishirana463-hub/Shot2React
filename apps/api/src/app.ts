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
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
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
import { putImage, getImage, deleteImage } from "./storage.js";
import { generate, type GenerationEvent } from "./llm.js";
import { validateCode } from "./validator.js";
import { listProjects } from "./projects.js";
import { deleteAccount, drainStorageDeletions } from "./deletion.js";
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}
const route =
  (fn: (req: Request, res: Response) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
const titleSchema = z.object({ title: z.string().trim().min(1).max(100) });
export const activeStreams = new Map<string, AbortController>();
export async function createApp(db: Database) {
  const app = express();
  app.disable("x-powered-by");
  if (config.NODE_ENV === "production") app.set("trust proxy", 1);
  app.use(
    pinoHttp({
      autoLogging: config.NODE_ENV !== "test",
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        "res.headers.set-cookie",
      ],
      serializers: {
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
    }),
  );
  app.use((req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      if (
        (origin && origin !== config.WEB_ORIGIN) ||
        req.get("sec-fetch-site") === "cross-site"
      )
        return next(
          new ApiError(403, "ORIGIN_REJECTED", "This request is not allowed."),
        );
      if (!req.is("application/json") && !req.is("multipart/form-data"))
        return next(
          new ApiError(415, "CONTENT_TYPE", "Send JSON or an image upload."),
        );
    }
    next();
  });
  app.use(express.json({ limit: "120kb" }));
  await fs.mkdir(dataDir, { recursive: true });
  let secret = config.SESSION_SECRET;
  if (!secret) {
    const f = path.join(dataDir, "session-secret");
    try {
      secret = await fs.readFile(f, "utf8");
    } catch {
      secret = randomBytes(48).toString("hex");
      await fs.writeFile(f, secret, { mode: 0o600 });
    }
  }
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
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/config", (_req, res) =>
    res.json({
      provider: config.LLM_PROVIDER,
      googleEnabled,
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
  const publicLimit = rateLimit({ windowMs: 60000, limit: 60 });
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
      await db.query("UPDATE shares SET view_count=view_count+1 WHERE id=$1", [
        r.rows[0].id,
      ]);
      const { code, title, created_at } = r.rows[0];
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
      res.json(
        await listProjects(
          db,
          req.session.userId!,
          req.query.q,
          req.query.cursor,
        ),
      );
    }),
  );
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 1 },
  });
  app.post(
    "/api/projects",
    upload.single("image"),
    route(async (req, res) => {
      if (!req.file)
        throw new ApiError(400, "IMAGE_REQUIRED", "Choose a screenshot first.");
      const type = await fileTypeFromBuffer(req.file.buffer);
      if (
        !type ||
        !["image/png", "image/jpeg", "image/webp"].includes(type.mime)
      )
        throw new ApiError(
          400,
          "INVALID_IMAGE",
          "Choose a valid PNG, JPG, or WebP screenshot.",
        );
      let image;
      try {
        image = await sharp(req.file.buffer, {
          limitInputPixels: 40000000,
          animated: false,
        })
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 88 })
          .toBuffer({ resolveWithObject: true });
      } catch {
        throw new ApiError(
          400,
          "INVALID_IMAGE",
          "This image is corrupt or too large to decode.",
        );
      }
      const title = titleSchema.parse({
        title:
          req.body.title ||
          req.file.originalname.replace(/\.[^.]+$/, "") ||
          "Untitled project",
      }).title;
      const id = randomUUID(),
        key = randomUUID() + ".webp";
      await putImage(key, image.data);
      try {
        await db.query(
          "INSERT INTO projects(id,user_id,title,image_key,image_width,image_height) VALUES($1,$2,$3,$4,$5,$6)",
          [
            id,
            req.session.userId!,
            title,
            key,
            image.info.width,
            image.info.height,
          ],
        );
      } catch (e) {
        await deleteImage(key);
        throw e;
      }
      res.status(201).json({ id, title });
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
      res.json({ ...safe, versions: versions.rows, shares: shares.rows });
    }),
  );
  app.get(
    "/api/projects/:id/image",
    route(async (req, res) => {
      const p = await owned(db, req.session.userId, req.params.id!);
      res
        .set("Cache-Control", "private, no-store")
        .type("webp")
        .send(await getImage(p.image_key));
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
      res.json(r.rows[0]);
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
    rateLimit({ windowMs: 60000, limit: 12 }),
    route(async (req, res) => {
      const input = generationSchema.parse(req.body);
      const reserved = await reserve(
        db,
        req.session.userId,
        req.params.id!,
        input,
      );
      const controller = new AbortController();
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
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      const send = (event: string, data: unknown) => {
        if (!res.destroyed)
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const heartbeat = setInterval(() => {
        if (!res.destroyed) res.write(": heartbeat\n\n");
      }, 10000);
      res.on("close", () => {
        if (!completed) controller.abort();
      });
      send("start", { versionNo: reserved.versionNo });
      let promptTokens: number | null = null;
      let completionTokens: number | null = null;
      const cost = () =>
        promptTokens === null || completionTokens === null
          ? null
          : estimatedCost(promptTokens, completionTokens);
      try {
        const image = await getImage(reserved.project.image_key);
        let raw = "";
        let artifact:
          Extract<GenerationEvent, { type: "artifact" }> | undefined;
        send("reset", {});
        for await (const event of generate({
          image,
          instruction: input.instruction,
          currentCode: reserved.base?.code,
          currentFiles: reserved.base?.files,
          options: input.options,
          signal: controller.signal,
        })) {
          resetWatchdog();
          switch (event.type) {
            case "delta":
              raw += event.text;
              if (Buffer.byteLength(raw) > 120 * 1024)
                throw new Error("Generated component is too large.");
              send("delta", { text: event.text });
              break;
            case "stage":
              send("stage", { text: event.text });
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
            "UPDATE generations SET code=$1,status='succeeded',prompt_tokens=$2,completion_tokens=$3,latency_ms=$4,files=$6,analysis=$7,visual_score=$8,estimated_usd=$9 WHERE id=$5 AND status='streaming' RETURNING id",
            [
              code,
              promptTokens,
              completionTokens,
              Date.now() - started,
              reserved.id,
              artifact?.files ?? null,
              artifact?.analysis ?? null,
              artifact?.score ?? null,
              cost(),
            ],
          );
          if (!saved.rows.length)
            throw new Error("Generation reservation expired.");
          await tx.query("UPDATE projects SET updated_at=now() WHERE id=$1", [
            req.params.id!,
          ]);
        });
        completed = true;
        send("done", { id: reserved.id, code, versionNo: reserved.versionNo });
      } catch (e) {
        const canceled = controller.signal.aborted && !timedOut;
        if (!canceled)
          req.log.error(
            { errorType: (e as Error).name, errorCode: (e as any).code },
            "Generation failed",
          );
        await db.query(
          "UPDATE generations SET status=$1,error_code=$2,prompt_tokens=$5,completion_tokens=$6,estimated_usd=$7 WHERE id=$3 AND status=$4",
          [
            canceled ? "canceled" : "failed",
            timedOut ? "TIMEOUT" : canceled ? "CANCELED" : "GENERATION_FAILED",
            reserved.id,
            "streaming",
            promptTokens,
            completionTokens,
            cost(),
          ],
        );
        send("error", {
          code: timedOut ? "TIMEOUT" : "GENERATION_FAILED",
          message: canceled
            ? "Generation canceled. No credit used."
            : timedOut
              ? "The AI took too long. Please retry. No credit used."
              : "Generation could not complete. Please retry. No credit used.",
        });
      } finally {
        req.log.info(
          {
            generationId: reserved.id,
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
        activeStreams.delete(req.params.id!);
        res.end();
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
          message: "Upload one image, 5 MB or smaller.",
        },
      });
    if (!(err instanceof ApiError))
      req.log.error({ errorType: err.name, code: err.code }, "Request failed");
    res.status(err.status || 500).json({
      error: {
        code: err.code || "INTERNAL_ERROR",
        ...(err instanceof ApiError && err.details
          ? { details: err.details }
          : {}),
        message:
          err instanceof ApiError
            ? err.message
            : "Something went wrong. Please try again.",
      },
    });
  });
  return app;
}
