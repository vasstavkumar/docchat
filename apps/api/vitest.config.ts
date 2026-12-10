import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      GEMINI_API_KEY: "test-key-not-used",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://docchat_app:docchat_app@localhost:5433/docchat",
      MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/docchat",
      WEB_ORIGIN: "http://localhost:3000",
      RUN_WORKER: "false",
    },
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
