import { createDatabase } from "./db.js";
import { createApp, activeStreams } from "./app.js";
import { GeminiProvider } from "./model.js";
import { config } from "./config.js";
import { cleanup, startCleanupJob } from "./cleanup.js";
if (config.LLM_PROVIDER === "gemini") void new GeminiProvider().checkModel();
const db = await createDatabase();
await cleanup(db);
const stopCleanup = startCleanupJob(db, () =>
  console.error("Generation cleanup failed; retrying in one minute."),
);
const app = await createApp(db);
const server = app.listen(
  config.PORT,
  config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
  () =>
    console.log(
      `Shot2React API ready on port ${config.PORT} (${config.LLM_PROVIDER} provider)`,
    ),
);
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    stopCleanup();
    for (const c of activeStreams.values()) c.abort();
    server.close(() => {
      void db.close().then(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
