import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "./app.js";
import { cleanup, CLEANUP_INTERVAL_MS } from "./cleanup.js";
import { createDatabase } from "./db.js";

async function initialize() {
  const db = await createDatabase();
  const app = await createApp(db);
  return { app, db };
}

let instance: ReturnType<typeof initialize> | undefined;
let nextCleanup = 0;

// Keep the Express request stream intact for Multer and SSE. Reuse the pool
// across warm requests and perform maintenance even when timers are frozen.
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const { app, db } = await (instance ??= initialize().catch((error) => {
    instance = undefined;
    throw error;
  }));
  if (Date.now() >= nextCleanup) {
    nextCleanup = Date.now() + CLEANUP_INTERVAL_MS;
    await cleanup(db).catch(() => console.error("Scheduled cleanup failed"));
  }
  app(req, res);
}
