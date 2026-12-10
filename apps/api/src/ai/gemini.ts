import { config } from "../config.js";
import { logger } from "../logger.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const EMBED_DIM = 768;
const EMBED_BATCH = 100;
const GENERATE_TIMEOUT_MS = 25_000;
const OVERLOAD_COOLDOWN_MS = 120_000;

export class AiUnavailableError extends Error {
  constructor(message = "The AI service is temporarily unavailable") {
    super(message);
  }
}

type Part = { text: string };
type GenerateRequest = {
  system: string;
  user: string;
  schema: object;
  temperature?: number;
  maxOutputTokens?: number;
  budgetMs?: number;
};
type GenerateResult = { text: string; model: string };

const cooldownUntil = new Map<string, number>();
const noThinkingConfig = new Set<string>();
const noJsonMode = new Set<string>();
const disabled = new Set<string>();

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

async function call(model: string, method: string, body: unknown, timeoutMs: number): Promise<any> {
  const res = await fetch(`${BASE}/${model}:${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": config.GEMINI_API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.ok) return res.json();
  const payload: any = await res.json().catch(() => ({}));
  const retryDelay = payload?.error?.details?.find((d: any) => d.retryDelay)?.retryDelay as string | undefined;
  const retryAfterMs = retryDelay ? Math.ceil(parseFloat(retryDelay) * 1000) : undefined;
  throw new ApiError(res.status, payload?.error?.message ?? res.statusText, retryAfterMs);
}

function isGemma(model: string) {
  return model.startsWith("gemma");
}

function buildBody(model: string, req: GenerateRequest) {
  const jsonMode = !isGemma(model) && !noJsonMode.has(model);
  const generationConfig: Record<string, unknown> = {
    temperature: req.temperature ?? 0,
    maxOutputTokens: req.maxOutputTokens ?? 4096,
  };
  if (jsonMode) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = req.schema;
  }
  if (!isGemma(model) && !noThinkingConfig.has(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
  }
  const userParts: Part[] = [{ text: req.user }];
  if (!jsonMode) {
    userParts.push({
      text: `Respond with a single JSON object and nothing else. It must match this JSON schema:\n${JSON.stringify(req.schema)}`,
    });
  }
  if (isGemma(model)) {
    return { contents: [{ role: "user", parts: [{ text: req.system }, ...userParts] }], generationConfig };
  }
  return {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: "user", parts: userParts }],
    generationConfig,
  };
}

function extractText(response: any): string {
  const parts: any[] = response?.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (!text) {
    const reason = response?.candidates?.[0]?.finishReason ?? response?.promptFeedback?.blockReason ?? "empty";
    throw new ApiError(502, `No content (${reason})`);
  }
  return text;
}

export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("Model did not return JSON");
  }
}

/** Tries each configured model in order; quota and overload errors move on to the next model. */
export async function generateJson<T>(req: GenerateRequest, parse: (value: unknown) => T): Promise<GenerateResult & { value: T }> {
  const enabled = config.GEMINI_ANSWER_MODELS.filter((m) => !disabled.has(m));
  const ready = enabled.filter((m) => (cooldownUntil.get(m) ?? 0) <= Date.now());
  const soonest = [...enabled].sort((x, y) => (cooldownUntil.get(x) ?? 0) - (cooldownUntil.get(y) ?? 0)).slice(0, 1);
  const models = ready.length ? ready : soonest;
  let lastError: unknown;
  const deadline = Date.now() + (req.budgetMs ?? 40_000);
  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 1500) break;
      const started = Date.now();
      const timeoutMs = Math.min(GENERATE_TIMEOUT_MS, remaining);
      try {
        const response = await call(model, "generateContent", buildBody(model, req), timeoutMs);
        const text = extractText(response);
        const value = parse(parseJsonLoose(text));
        logger.info("ai generate", { model, ms: Date.now() - started, tokens: response?.usageMetadata?.totalTokenCount });
        return { text, model, value };
      } catch (err) {
        lastError = err;
        if (err instanceof ApiError) {
          if (err.status === 400 && /thinking/i.test(err.message) && !noThinkingConfig.has(model)) {
            noThinkingConfig.add(model);
            continue;
          }
          if (err.status === 400 && /json|schema|mime/i.test(err.message) && !noJsonMode.has(model)) {
            noJsonMode.add(model);
            continue;
          }
          if (err.status === 400 && !noThinkingConfig.has(model)) {
            noThinkingConfig.add(model);
            continue;
          }
          if (err.status === 404 || err.status === 403) {
            disabled.add(model);
            break;
          }
          if (err.status === 429) {
            cooldownUntil.set(model, Date.now() + (err.retryAfterMs ?? 60_000));
            logger.warn("ai quota", { model, retryAfterMs: err.retryAfterMs ?? 60_000 });
            break;
          }
          if (err.status >= 500) {
            logger.warn("ai upstream error", { model, status: err.status });
            cooldownUntil.set(model, Date.now() + OVERLOAD_COOLDOWN_MS);
            break;
          }
          logger.warn("ai request rejected", { model, status: err.status });
          break;
        }
        if (err instanceof Error && err.name === "TimeoutError") {
          logger.warn("ai timeout", { model, timeoutMs });
          if (timeoutMs === GENERATE_TIMEOUT_MS) cooldownUntil.set(model, Date.now() + OVERLOAD_COOLDOWN_MS);
          break;
        }
        logger.warn("ai bad output", { model, attempt });
        if (attempt < 1) continue;
        break;
      }
    }
  }
  logger.error("ai exhausted all models", { tried: models.length, last: lastError instanceof Error ? lastError.message.slice(0, 120) : "unknown" });
  throw new AiUnavailableError();
}

function normalize(v: number[]): number[] {
  const norm = Math.hypot(...v);
  return norm ? v.map((x) => x / norm) : v;
}

export type EmbedTask = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

/** Embeds in batches, waiting out free-tier rate limits instead of failing the whole ingestion. */
export async function embed(
  texts: { text: string; title?: string }[],
  task: EmbedTask,
  onBatch?: (done: number, total: number) => Promise<void> | void,
): Promise<number[][]> {
  const model = config.GEMINI_EMBED_MODEL;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const body = {
      requests: batch.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t.text }] },
        taskType: task,
        ...(task === "RETRIEVAL_DOCUMENT" && t.title ? { title: t.title } : {}),
        outputDimensionality: EMBED_DIM,
      })),
    };
    let response: any;
    for (let attempt = 0; ; attempt++) {
      try {
        response = await call(model, "batchEmbedContents", body, 60_000);
        break;
      } catch (err) {
        const retryable = err instanceof ApiError ? err.status === 429 || err.status >= 500 : true;
        if (!retryable || attempt >= 6) {
          throw err instanceof ApiError && err.status === 429 ? new AiUnavailableError("Embedding quota exhausted") : err;
        }
        const wait = err instanceof ApiError && err.retryAfterMs ? err.retryAfterMs : Math.min(60_000, 2000 * 2 ** attempt);
        logger.warn("embed retry", { attempt, waitMs: wait });
        await sleep(wait);
      }
    }
    for (const e of response.embeddings as { values: number[] }[]) out.push(normalize(e.values));
    await onBatch?.(Math.min(i + EMBED_BATCH, texts.length), texts.length);
  }
  return out;
}

export async function embedQuery(text: string): Promise<number[]> {
  const [vector] = await embed([{ text }], "RETRIEVAL_QUERY");
  if (!vector) throw new AiUnavailableError();
  return vector;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
