import { z } from "zod";
import { embedQuery, generateJson } from "../ai/gemini.js";
import { withUser } from "../db.js";
import { logger } from "../logger.js";
import { ANSWER_SCHEMA, ANSWER_SYSTEM, REWRITE_SCHEMA, REWRITE_SYSTEM, answerPrompt, rewritePrompt } from "./prompts.js";
import { retrieve, type Retrieved } from "./retrieve.js";
import { renderAnswer, verifyAnswer, type VerifiedCitation } from "./verify.js";

const draftSchema = z.object({
  status: z.enum(["answered", "not_found"]),
  sentences: z
    .array(
      z.object({
        text: z.string(),
        bullet: z.boolean().optional(),
        citations: z.array(z.object({ passage: z.string(), quote: z.string() })).default([]),
      }),
    )
    .default([]),
});


export type Diagnostics = {
  reason: "gate" | "model" | "verification" | null;
  topSimilarity: number | null;
  model: string | null;
  rewrittenQuestion: string | null;
  repaired?: boolean;
  droppedSentences: number;
  dropReasons: string[];
};

export type Outcome =
  | { status: "answered"; content: string; citations: VerifiedCitation[]; model: string; diagnostics: Diagnostics }
  | { status: "not_found"; nearby: Retrieved[]; model: string | null; diagnostics: Diagnostics };

type Turn = { question: string; answer: string };

const NEARBY = 3;

/**
 * Follow-ups like "and in Q3?" retrieve nothing useful on their own, so they are rewritten into a
 * self-contained question first. If the rewrite fails we fall back to concatenating the previous question.
 */
async function standaloneQuestion(question: string, history: Turn[]): Promise<string> {
  const fallback = `${question}\n${history.at(-1)?.question ?? ""}`.trim();
  try {
    const { value } = await generateJson(
      {
        system: REWRITE_SYSTEM,
        user: rewritePrompt(question, history.slice(-3)),
        schema: REWRITE_SCHEMA,
        maxOutputTokens: 256,
        budgetMs: 8_000,
      },
      (v) => z.object({ standalone: z.string().min(1).max(1000) }).parse(v),
    );
    return value.standalone.trim();
  } catch {
    return fallback;
  }
}

export async function answerQuestion(args: {
  userId: string;
  question: string;
  documentIds: string[] | null;
  history: Turn[];
}): Promise<Outcome> {
  const { userId, question, documentIds, history } = args;
  const searchText = history.length ? await standaloneQuestion(question, history) : question;
  const rewritten = searchText === question ? null : searchText;

  const vector = await embedQuery(searchText);
  const retrieval = await withUser(userId, (tx) => retrieve(tx, userId, searchText, vector, documentIds));
  const nearby = retrieval.passages.slice(0, NEARBY);
  const base = {
    topSimilarity: Number(retrieval.topSimilarity.toFixed(4)),
    rewrittenQuestion: rewritten,
    droppedSentences: 0,
    dropReasons: [] as string[],
  };

  if (!retrieval.passed) {
    return { status: "not_found", nearby, model: null, diagnostics: { ...base, reason: "gate", model: null } };
  }

  const prompt = answerPrompt(rewritten ? `${question}\n(In context: ${rewritten})` : question, retrieval.passages, history.slice(-3));
  const verifyAgainst = `${question} ${rewritten ?? ""}`;
  const draftOnce = (user: string) =>
    generateJson({ system: ANSWER_SYSTEM, user, schema: ANSWER_SCHEMA, budgetMs: 30_000 }, (v) => draftSchema.parse(v));

  let { value: draft, model } = await draftOnce(prompt);
  if (draft.status === "not_found" || draft.sentences.length === 0) {
    return { status: "not_found", nearby, model, diagnostics: { ...base, reason: "model", model } };
  }

  let verified = verifyAnswer(draft.sentences, retrieval.passages, verifyAgainst);
  let repaired = false;
  if (verified.sentences.length === 0 && verified.dropped.length > 0) {
    const retry = await draftOnce(`${prompt}\n\n${repairNote(verified.dropped.map((d) => d.reason))}`).catch(() => null);
    if (retry && retry.value.status === "answered") {
      const second = verifyAnswer(retry.value.sentences, retrieval.passages, verifyAgainst);
      if (second.sentences.length > 0) {
        ({ value: draft, model } = retry);
        verified = second;
        repaired = true;
      }
    }
  }

  const diagnostics: Diagnostics = {
    ...base,
    reason: null,
    model,
    repaired,
    droppedSentences: verified.dropped.length,
    dropReasons: verified.dropped.map((d) => d.reason),
  };
  logger.info("answer verified", { model, kept: verified.sentences.length, dropped: verified.dropped.length, repaired });

  if (verified.sentences.length === 0) {
    return { status: "not_found", nearby, model, diagnostics: { ...diagnostics, reason: "verification" } };
  }
  return { status: "answered", content: renderAnswer(verified.sentences), citations: verified.citations, model, diagnostics };
}

function repairNote(reasons: string[]): string {
  const issues = new Set(reasons);
  const notes = ["Your previous answer could not be verified against the passages."];
  if (issues.has("ungrounded_number")) notes.push("Every number must be copied exactly as written in your quote: same digits, separators and units. Do not convert units or round.");
  if (issues.has("quote_not_found") || issues.has("quote_too_short")) notes.push("Each quote must be copied character-for-character from the passage and contain the stated fact.");
  if (issues.has("no_citation") || issues.has("unknown_passage")) notes.push("Every sentence needs a citation to one of the given passage ids.");
  return notes.join(" ");
}
