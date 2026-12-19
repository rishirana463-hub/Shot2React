import type { Queryable } from "./db.js";
import { drainStorageDeletions } from "./deletion.js";
import { dayWindow } from "./services.js";

export const CLEANUP_INTERVAL_MS = 60_000;

export async function cleanup(db: Queryable) {
  const stale = await db.query(
    `UPDATE generations SET status='failed',error_code='STALE'
     WHERE status='streaming' AND created_at < clock_timestamp()-interval '5 minutes'
     RETURNING id`,
  );
  await db.query("DELETE FROM sessions WHERE expire < clock_timestamp()");
  await db.query("DELETE FROM deleted_usage WHERE day_start < $1", [
    dayWindow().start,
  ]);
  await drainStorageDeletions(db);
  return stale.rows.length;
}

export function startCleanupJob(
  db: Queryable,
  onError: (error: unknown) => void,
) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await cleanup(db);
    } catch (error) {
      onError(error);
    } finally {
      running = false;
    }
  }, CLEANUP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
