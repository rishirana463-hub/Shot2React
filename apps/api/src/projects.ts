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
  sort?: unknown,
) {
  const search = z
    .string()
    .max(100)
    .parse(query ?? "");
  const byName = z.enum(["recent", "name"]).parse(sort ?? "recent") === "name";
  const nameCursor = cursorSchema
    .omit({ updatedAt: true })
    .extend({ name: z.string().max(100) });
  const token = z.string().max(1024).optional().parse(rawCursor);
  let cursor:
    z.infer<typeof cursorSchema> | z.infer<typeof nameCursor> | undefined;
  if (token) {
    try {
      cursor = (byName ? nameCursor : cursorSchema).parse(
        JSON.parse(Buffer.from(token, "base64url").toString("utf8")),
      );
    } catch {
      throw new ApiError(400, "VALIDATION_ERROR", "Invalid project cursor.");
    }
  }
  // Literal substring search: '%' and '_' in titles are not wildcard operators.
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const order = byName
    ? "AND ($3::text IS NULL OR (lower(p.title),p.id)>(lower($3),$4)) ORDER BY lower(p.title),p.id"
    : "AND ($3::timestamptz IS NULL OR (date_trunc('milliseconds',p.updated_at),p.id)<($3,$4)) ORDER BY date_trunc('milliseconds',p.updated_at) DESC,p.id DESC";
  const result = await db.query(
    `SELECT p.id,p.title,p.image_width,p.image_height,p.created_at,
       date_trunc('milliseconds',p.updated_at) AS updated_at,
       (SELECT count(*)::int FROM generations g WHERE g.project_id=p.id AND status='succeeded') AS version_count
     FROM projects p WHERE user_id=$1 AND title ILIKE $2
       ${order} LIMIT 31`,
    [
      userId,
      pattern,
      cursor ? ("name" in cursor ? cursor.name : cursor.updatedAt) : null,
      cursor?.id ?? null,
    ],
  );
  const projects = result.rows.slice(0, 30);
  const last = projects.at(-1);
  const nextCursor =
    result.rows.length > 30
      ? Buffer.from(
          JSON.stringify({
            ...(byName
              ? { name: last.title }
              : { updatedAt: new Date(last.updated_at).toISOString() }),
            id: last.id,
          }),
        ).toString("base64url")
      : null;
  return { projects, nextCursor };
}
