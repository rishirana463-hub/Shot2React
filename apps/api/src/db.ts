import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import session from "express-session";
import fs from "node:fs/promises";
import path from "node:path";
import { config, dataDir, root } from "./config.js";
export interface Queryable {
  query(sql: string, params?: any[]): Promise<{ rows: any[] }>;
}
export interface Database extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export async function createDatabase(
  memory = false,
  connectionString = config.DATABASE_URL,
): Promise<Database> {
  let db: Database;
  if (connectionString && !memory) {
    const pool = new pg.Pool({ connectionString });
    db = {
      query: (s, p) => pool.query(s, p),
      transaction: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
          const r = await fn(c);
          await c.query("COMMIT");
          return r;
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
  } else {
    await fs.mkdir(dataDir, { recursive: true });
    const p = new PGlite(memory ? undefined : path.join(dataDir, "postgres"));
    await p.waitReady;
    db = {
      query: (s, v) => p.query(s, v),
      transaction: (fn) => p.transaction((tx) => fn(tx)),
      close: () => p.close(),
    };
  }
  if (config.NODE_ENV === "production") return db;
  // Local embedded databases bootstrap from the same checked-in release migrations.
  const migrations = path.join(root, "apps/api/prisma/migrations");
  for (const entry of (await fs.readdir(migrations, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const migration = await fs.readFile(
      path.join(migrations, entry.name, "migration.sql"),
      "utf8",
    );
    for (const sql of migration.split(";").filter((s) => s.trim()))
      await db.query(sql);
  }
  return db;
}
export class PgSessionStore extends session.Store {
  constructor(private db: Database) {
    super();
  }
  get(sid: string, cb: (err: any, session?: any) => void) {
    this.db
      .query("SELECT sess FROM sessions WHERE sid=$1 AND expire>now()", [sid])
      .then((r) => cb(null, r.rows[0]?.sess))
      .catch(cb);
  }
  set(sid: string, sess: session.SessionData, cb?: (err?: any) => void) {
    this.db
      .query(
        "INSERT INTO sessions(sid,sess,expire,user_id) VALUES($1,$2,$3,$4) ON CONFLICT(sid) DO UPDATE SET sess=$2,expire=$3,user_id=$4",
        [
          sid,
          JSON.stringify(sess),
          sess.cookie.expires || new Date(Date.now() + 7 * 86400000),
          sess.userId || null,
        ],
      )
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }
  destroy(sid: string, cb?: (err?: any) => void) {
    this.db
      .query("DELETE FROM sessions WHERE sid=$1", [sid])
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }
  touch(sid: string, sess: session.SessionData, cb?: (err?: unknown) => void) {
    // A request that ends after logout must never recreate the session.
    this.db
      .query(
        "UPDATE sessions SET expire=GREATEST(expire,$2) WHERE sid=$1 AND expire>now()",
        [sid, sess.cookie.expires ?? new Date(Date.now() + 7 * 86400000)],
      )
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }
}
