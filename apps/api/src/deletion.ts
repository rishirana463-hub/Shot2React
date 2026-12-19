import type { Database, Queryable } from "./db.js";
import { deleteImage } from "./storage.js";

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
    await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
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
