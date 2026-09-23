import { z } from "zod";
import type { Queryable } from "./db.js";
import { ApiError } from "./services.js";

const cursorSchema = z.object({
  updatedAt: z.string().datetime(),
  id: z.string().uuid(),
});

export async function listProjects(
  db: Queryable,
  userId: string,
  query: unknown,
  rawCursor: unknown,
) {
  const search = z
    .string()
    .max(100)
    .parse(query ?? "");
  const token = z.string().max(512).optional().parse(rawCursor);
  let cursor: z.infer<typeof cursorSchema> | undefined;
  if (token) {
    try {
      cursor = cursorSchema.parse(
        JSON.parse(Buffer.from(token, "base64url").toString("utf8")),
      );
    } catch {
      throw new ApiError(400, "VALIDATION_ERROR", "Invalid project cursor.");
    }
  }
  // Literal substring search: '%' and '_' in titles are not wildcard operators.
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const result = await db.query(
    `SELECT p.id,p.title,p.image_width,p.image_height,p.created_at,
       date_trunc('milliseconds',p.updated_at) AS updated_at,
       (SELECT count(*)::int FROM generations g WHERE g.project_id=p.id AND status='succeeded') AS version_count
     FROM projects p WHERE user_id=$1 AND title ILIKE $2
       AND ($3::timestamptz IS NULL OR (date_trunc('milliseconds',p.updated_at),p.id)<($3,$4))
     ORDER BY date_trunc('milliseconds',p.updated_at) DESC,p.id DESC LIMIT 31`,
    [userId, pattern, cursor?.updatedAt ?? null, cursor?.id ?? null],
  );
  const projects = result.rows.slice(0, 30);
  const last = projects.at(-1);
  const nextCursor =
    result.rows.length > 30
      ? Buffer.from(
          JSON.stringify({
            updatedAt: new Date(last.updated_at).toISOString(),
            id: last.id,
          }),
        ).toString("base64url")
      : null;
  return { projects, nextCursor };
}
