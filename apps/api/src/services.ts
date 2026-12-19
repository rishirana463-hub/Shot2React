import { createHash, randomUUID } from "node:crypto";
import type { Database, Queryable } from "./db.js";
import { config } from "./config.js";
import type { GenerationInput } from "@shot2react/shared";
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export async function owned(
  db: Queryable,
  userId: string | undefined,
  id: string,
) {
  const r = await db.query(
    "SELECT * FROM projects WHERE id=$1 AND user_id=$2",
    [id, userId],
  );
  if (!r.rows[0]) throw new ApiError(404, "NOT_FOUND", "Project not found.");
  return r.rows[0];
}
export function dayWindow(now = new Date()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return { start, resetsAt: new Date(+start + 86400000).toISOString() };
}
async function countUsage(
  db: Queryable,
  userId: string | null,
  { start, resetsAt }: ReturnType<typeof dayWindow>,
) {
  // One snapshot so a concurrent deletion cannot skip or double-count a charge.
  const r = await db.query(
    `SELECT (
       (SELECT count(*) FROM generations
        WHERE ($1::text IS NULL OR user_id=$1) AND created_at >= $2 AND created_at < $3
          AND status IN ('streaming','succeeded') AND model<>'restore')
       + (SELECT coalesce(sum(amount),0) FROM deleted_usage
          WHERE ($1::text IS NULL OR user_id=$1) AND day_start=$2)
     )::int AS count`,
    [userId, start, resetsAt],
  );
  return r.rows[0].count as number;
}
export async function usage(
  db: Queryable,
  userId: string,
  window = dayWindow(),
) {
  return {
    used: await countUsage(db, userId, window),
    limit: config.FREE_DAILY_LIMIT,
    resetsAt: window.resetsAt,
  };
}
export async function reserve(
  db: Database,
  userId: string,
  projectId: string,
  input: GenerationInput,
  key?: string,
) {
  const hash = key
    ? createHash("sha256").update(JSON.stringify(input)).digest("hex")
    : null;
  return db.transaction(async (tx) => {
    // TRD §8: lock the user before counting and inserting, across API instances.
    const user = await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
      userId,
    ]);
    if (!user.rows[0])
      throw new ApiError(401, "UNAUTHENTICATED", "Please sign in again.");
    const project = await owned(tx, userId, projectId);
    if (key) {
      const previous = (
        await tx.query(
          `SELECT id, project_id, request_hash, status, code, version_no
         FROM generations WHERE user_id=$1 AND idempotency_key=$2`,
          [userId, key],
        )
      ).rows[0];
      if (previous) {
        if (previous.project_id !== projectId || previous.request_hash !== hash)
          throw new ApiError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "This request key was used for different input. Start a new request.",
          );
        if (previous.status === "succeeded")
          return {
            id: previous.id,
            versionNo: previous.version_no,
            replay: true as const,
            code: previous.code,
          };
        if (previous.status === "streaming")
          throw new ApiError(
            409,
            "GENERATION_IN_PROGRESS",
            "This request is still running. Try again shortly.",
          );
        // A canceled or failed attempt has no saved result and used no credit.
        // Transfer its key to the retry only if this reservation commits.
        await tx.query(
          "UPDATE generations SET idempotency_key=NULL WHERE id=$1",
          [previous.id],
        );
      }
    }
    const running = await tx.query(
      "SELECT id FROM generations WHERE project_id=$1 AND status='streaming'",
      [projectId],
    );
    if (running.rows.length)
      throw new ApiError(
        409,
        "GENERATION_IN_PROGRESS",
        "This project is already generating.",
      );
    // An additional lock keeps the global spend cap race-safe across users.
    // Always acquire locks in user-then-global order, including version restores.
    await tx.query("SELECT id FROM quota_lock WHERE id=1 FOR UPDATE");
    const reservedAt = new Date();
    const window = dayWindow(reservedAt);
    const u = await usage(tx, userId, window);
    if (u.used >= u.limit)
      throw new ApiError(
        429,
        "QUOTA_EXCEEDED",
        `Your daily limit resets at ${u.resetsAt}.`,
        { resetsAt: u.resetsAt },
      );
    if (
      (await countUsage(tx, null, window)) >= config.GLOBAL_DAILY_GENERATION_CAP
    )
      throw new ApiError(
        503,
        "LLM_UNAVAILABLE",
        "The studio is at capacity. Please try again tomorrow.",
      );
    const {
      rows: [base],
    } = await tx.query(
      `SELECT version_no,code,files,model,analysis,edit FROM generations
       WHERE project_id=$1 AND user_id=$2 AND status='succeeded'
         AND ($3::int IS NULL OR version_no=$3)
       ORDER BY version_no DESC LIMIT 1`,
      [projectId, userId, input.baseVersionNo ?? null],
    );
    if (input.baseVersionNo && !base)
      throw new ApiError(404, "NOT_FOUND", "Base version not found.");
    const n = await tx.query(
      "SELECT COALESCE(max(version_no),0)+1 AS n FROM generations WHERE project_id=$1",
      [projectId],
    );
    const id = randomUUID(),
      versionNo = n.rows[0].n;
    await tx.query(
      "INSERT INTO generations(id,project_id,user_id,version_no,base_version_no,instruction,options,status,model,created_at,idempotency_key,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,'streaming',$8,$9,$10,$11)",
      [
        id,
        projectId,
        userId,
        versionNo,
        base?.version_no || null,
        input.instruction,
        JSON.stringify(input.options),
        config.LLM_PROVIDER === "fake" ? "sample-provider" : config.LLM_MODEL,
        reservedAt, // Count and insert in the same window, even after waiting across midnight.
        key ?? null,
        hash,
      ],
    );
    return { id, versionNo, base, project, replay: false as const };
  });
}
