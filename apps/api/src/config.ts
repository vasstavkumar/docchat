import { z } from "zod";

const csv = (fallback: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v : fallback).split(",").map((s) => s.trim()).filter(Boolean));

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgres://docchat_app:docchat_app@localhost:5433/docchat"),
  MIGRATION_DATABASE_URL: z.string().optional(),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_ANSWER_MODELS: csv("gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemma-4-26b-a4b-it,gemini-3.5-flash,gemma-4-31b-it,gemini-3.8-flash"),
  GEMINI_EMBED_MODEL: z.string().optional().transform((v) => v?.trim() || "gemini-embedding-001"),
  FALLBACK_BASE_URL: z.string().default("https://api.groq.com/openai/v1"),
  FALLBACK_API_KEY: z.string().optional(),
  FALLBACK_MODELS: csv("openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b"),
  SESSION_SECRET: z.string().min(16).default("local-dev-session-secret-change-me"),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  MAX_UPLOAD_MB: z.coerce.number().default(50),
  MAX_PAGES_PER_DOC: z.coerce.number().default(500),
  MAX_PAGES_PER_DAY: z.coerce.number().default(1500),
  MAX_QUESTIONS_PER_DAY: z.coerce.number().default(200),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  RUN_WORKER: z
    .string()
    .optional()
    .transform((v) => v !== "false"),
});

export type Config = z.infer<typeof schema>;

export const config: Config = schema.parse(process.env);
export const isProd = config.NODE_ENV === "production";
export const secureCookies = config.COOKIE_SECURE ? config.COOKIE_SECURE === "true" : isProd;
