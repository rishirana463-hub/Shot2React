import type { Database, Queryable } from "./db.js";
import { deleteImage } from "./storage.js";
import { dayWindow } from "./services.js";

// Remove the versions and preserve only today's successful charges in the
// same transaction. DELETE RETURNING sees the final status of a racing save.
export async function deleteGenerations(
  tx: Queryable,
  userId: string,
  projectId?: string,
) {
  await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
  const { start, resetsAt } = dayWindow();
  await tx.query(
    `WITH removed AS (
       DELETE FROM generations
       WHERE user_id=$1 AND ($2::text IS NULL OR project_id=$2)
       RETURNING status, model, created_at
     )
     INSERT INTO deleted_usage(user_id, day_start, amount)
     SELECT $1, $3, count(*)::int FROM removed
     WHERE status='succeeded' AND model<>'restore' AND created_at >= $3 AND created_at < $4
     HAVING count(*) > 0
     ON CONFLICT(user_id, day_start) DO UPDATE SET amount=deleted_usage.amount+excluded.amount`,
    [userId, projectId ?? null, start, resetsAt],
  );
}

export async function drainStorageDeletions(db: Queryable) {
  const pending = await db.query(
    "SELECT image_key FROM storage_deletions ORDER BY created_at LIMIT 100",
  );
  for (const { image_key } of pending.rows) {
    try {
      await deleteImage(image_key);
      await db.query("DELETE FROM storage_deletions WHERE image_key=$1", [
        image_key,
      ]);
    } catch {} // Retain keys for next cleanup tick; never discard failed deletions.
  }
  const remaining = await db.query(
    "SELECT count(*)::int AS n FROM storage_deletions",
  );
  return Number(remaining.rows[0].n);
}

export async function deleteAccount(db: Database, userId: string) {
  await db.transaction(async (tx) => {
    await deleteGenerations(tx, userId);
    await tx.query(
      "INSERT INTO storage_deletions(image_key) SELECT i.image_key FROM project_images i JOIN projects p ON p.id=i.project_id WHERE p.user_id=$1 ON CONFLICT DO NOTHING",
      [userId],
    );
    await tx.query(
      "INSERT INTO storage_deletions(image_key) SELECT image_key FROM projects WHERE user_id=$1 ON CONFLICT DO NOTHING",
      [userId],
    );
    await tx.query("DELETE FROM sessions WHERE sess->>'userId'=$1", [userId]);
    await tx.query("DELETE FROM users WHERE id=$1", [userId]);
  });
  return { storageCleanupPending: (await drainStorageDeletions(db)) > 0 };
}
