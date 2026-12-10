import { ask, ContractError, createConversation, retrieve, type Message, type PageCache } from "./api.js";
import type { GoldenCase } from "./golden.js";
import type { ApiClient } from "./http.js";
import { scoreAnswer, scoreRetrieval, unscoredResult, type CaseResult, type DocMap, type RetrievalScore } from "./score.js";

export type Context = {
  owner: ApiClient;
  docs: DocMap;
  pages: PageCache;
  delayMs: number;
  retrievalEnabled: boolean;
  answers: string[];
  conversations: string[];
};

export class AiUnavailable extends Error {}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function askOrThrow(ctx: Context, client: ApiClient, conversationId: string, question: string): Promise<Message> {
  await sleep(ctx.delayMs);
  const result = await ask(client, conversationId, question);
  if (result.kind === "ai_unavailable") throw new AiUnavailable(`${result.status} ${result.code}`);
  ctx.answers.push(result.message.content);
  return result.message;
}

export async function retrievalFor(ctx: Context, c: GoldenCase): Promise<RetrievalScore | null> {
  if (!ctx.retrievalEnabled || c.history.length) return null;
  const result = await retrieve(ctx.owner, c.question);
  if (result === "disabled") {
    ctx.retrievalEnabled = false;
    console.warn("  POST /api/debug/retrieve returned 404 (EVAL_ENDPOINTS off?); retrieval metrics skipped");
    return null;
  }
  return scoreRetrieval(c, result, ctx.docs);
}

async function answerCase(ctx: Context, c: GoldenCase): Promise<Omit<CaseResult, "retrieval">> {
  const conversationId = await createConversation(ctx.owner);
  ctx.conversations.push(conversationId);
  for (const turn of c.history) await askOrThrow(ctx, ctx.owner, conversationId, turn);
  await sleep(ctx.delayMs);
  const result = await ask(ctx.owner, conversationId, c.question);
  if (result.kind === "ai_unavailable") return unscoredResult(c, "ai_unavailable", `AI unavailable (${result.code})`);
  ctx.answers.push(result.message.content);
  return scoreAnswer(c, result.message, result.latencyMs, ctx.docs, ctx.pages);
}

const sessionLost = (error: unknown) => error instanceof ContractError && error.status === 401;

async function answerCaseSafely(ctx: Context, c: GoldenCase): Promise<Omit<CaseResult, "retrieval">> {
  try {
    return await answerCase(ctx, c);
  } catch (error) {
    if (sessionLost(error)) throw error;
    if (error instanceof AiUnavailable) return unscoredResult(c, "ai_unavailable", `AI unavailable (${error.message})`);
    return unscoredResult(c, "fail", error instanceof Error ? error.message : String(error));
  }
}

async function retrievalSafely(ctx: Context, c: GoldenCase): Promise<RetrievalScore | null> {
  try {
    return await retrievalFor(ctx, c);
  } catch (error) {
    if (sessionLost(error)) throw error;
    console.warn(`  retrieval failed for ${c.id}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function logResult(r: CaseResult) {
  const label = r.outcome === "pass" ? "PASS" : r.outcome === "fail" ? "FAIL" : "SKIP";
  const latency = r.latencyMs === null ? "" : `${(r.latencyMs / 1000).toFixed(1)}s`;
  const rank = r.retrieval ? ` rank=${r.retrieval.rank ?? "-"}` : "";
  const why = r.failures.length ? `  ${r.failures.join("; ")}` : "";
  console.log(`  ${label} ${r.id.padEnd(34)} ${(r.status ?? "-").padEnd(10)} ${latency.padStart(6)}${rank}${why}`);
}

export async function runCase(ctx: Context, c: GoldenCase): Promise<CaseResult> {
  const retrieval = await retrievalSafely(ctx, c);
  const result = { ...(await answerCaseSafely(ctx, c)), retrieval };
  logResult(result);
  return result;
}
