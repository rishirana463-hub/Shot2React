import type { Database } from "./db.js";
import { ApiError } from "./services.js";

// Explicit column lists keep credentials, object keys and share tokens out of exports.
export function accountExport(db: Database, owner: string) {
  return db.transaction(async (tx) => {
    await tx.query(
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
    );
    const query = async (sql: string) => (await tx.query(sql, [owner])).rows;
    const [user] = await query(
      "SELECT id,name,email,created_at FROM users WHERE id=$1",
    );
    if (!user)
      throw new ApiError(401, "UNAUTHENTICATED", "Please sign in again.");
    const projects = await query(`
      SELECT p.id,p.title,p.created_at,p.updated_at,
        jsonb_build_array(jsonb_build_object('index',0,'width',p.image_width,'height',p.image_height))
        || COALESCE((
          SELECT jsonb_agg(jsonb_build_object('index',position,'width',width,'height',height) ORDER BY position)
          FROM project_images WHERE project_id=p.id
        ),'[]'::jsonb) AS screenshots
      FROM projects p WHERE p.user_id=$1 ORDER BY p.created_at,p.id`);
    const generations = await query(`
      SELECT g.id,g.project_id,g.version_no,g.base_version_no,g.name,g.instruction,g.options,
        g.edit,g.status,g.error_code,g.model,g.code,g.files,g.analysis,g.visual_score,
        g.prompt_tokens,g.completion_tokens,g.latency_ms,g.estimated_usd,g.created_at
      FROM generations g JOIN projects p ON p.id=g.project_id
      WHERE g.user_id=$1 AND p.user_id=$1 ORDER BY g.project_id,g.version_no`);
    const feedback = await query(`
      SELECT f.generation_id,f.rating,f.comment
      FROM feedback f JOIN generations g ON g.id=f.generation_id
      WHERE f.user_id=$1 AND g.user_id=$1 ORDER BY g.created_at`);
    const shares = await query(`
      SELECT s.project_id,s.generation_id,s.created_at,s.revoked_at,s.view_count
      FROM shares s JOIN projects p ON p.id=s.project_id
      WHERE p.user_id=$1 ORDER BY s.created_at`);
    return { user, projects, generations, feedback, shares };
  });
}
