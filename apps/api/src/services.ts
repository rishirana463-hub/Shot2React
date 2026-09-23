import { randomUUID } from "node:crypto";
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
export async function usage(
  db: Queryable,
  userId: string | undefined,
  window = dayWindow(),
) {
  const { start, resetsAt } = window;
  const r = await db.query(
    "SELECT count(*)::int AS count FROM generations WHERE user_id=$1 AND created_at >= $2 AND created_at < $3 AND status IN ('streaming','succeeded')",
    [userId, start, resetsAt],
  );
  return { used: r.rows[0].count, limit: config.FREE_DAILY_LIMIT, resetsAt };
}
export async function reserve(
  db: Database,
  userId: string | undefined,
  projectId: string,
  input: GenerationInput,
) {
  return db.transaction(async (tx) => {
    // TRD §8: lock the user before counting and inserting, across API instances.
    const user = await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
      userId,
    ]);
    if (!user.rows[0])
      throw new ApiError(401, "UNAUTHENTICATED", "Please sign in again.");
    const project = await owned(tx, userId, projectId);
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
    const global = await tx.query(
      "SELECT count(*)::int AS count FROM generations WHERE created_at >= $1 AND created_at < $2 AND status IN ('streaming','succeeded')",
      [window.start, window.resetsAt],
    );
    if (global.rows[0].count >= config.GLOBAL_DAILY_GENERATION_CAP)
      throw new ApiError(
        503,
        "LLM_UNAVAILABLE",
        "The studio is at capacity. Please try again tomorrow.",
      );
    const bases = await tx.query(
      "SELECT * FROM generations WHERE project_id=$1 AND status='succeeded' ORDER BY version_no DESC",
      [projectId],
    );
    const base = input.baseVersionNo
      ? bases.rows.find((v) => v.version_no === input.baseVersionNo)
      : bases.rows[0];
    if (input.baseVersionNo && !base)
      throw new ApiError(404, "NOT_FOUND", "Base version not found.");
    const n = await tx.query(
      "SELECT COALESCE(max(version_no),0)+1 AS n FROM generations WHERE project_id=$1",
      [projectId],
    );
    const id = randomUUID(),
      versionNo = n.rows[0].n;
    await tx.query(
      "INSERT INTO generations(id,project_id,user_id,version_no,base_version_no,instruction,options,status,model,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,'streaming',$8,$9)",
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
      ],
    );
    return { id, versionNo, base, project };
  });
}
