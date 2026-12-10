import { createApp } from "./app.js";
import { config } from "./config.js";
import { assertSafeRole, pool } from "./db.js";
import { runIngest } from "./ingest/pipeline.js";
import { startWorker } from "./jobs.js";
import { logger } from "./logger.js";
import { migrate } from "./migrate.js";
import { runOverview } from "./rag/overview.js";

await migrate(config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL);
await assertSafeRole();

const server = createApp().listen(config.PORT, () => {
  logger.info("api listening", { port: config.PORT, models: config.GEMINI_ANSWER_MODELS.join(",") });
});

const stopWorker = config.RUN_WORKER ? startWorker({ ingest: runIngest, overview: runOverview }) : () => {};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopWorker();
    server.close(() => {
      void pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
