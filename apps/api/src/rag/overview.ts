import { z } from "zod";
import { AiUnavailableError, generateJson } from "../ai/gemini.js";
import { withUser } from "../db.js";
import { RetryLater } from "../jobs.js";
import { OVERVIEW_SCHEMA, OVERVIEW_SYSTEM, formatPassages } from "./prompts.js";
import { verifyAnswer, type Passage } from "./verify.js";

const OVERVIEW_CHAR_BUDGET = 40_000;

const INSTRUCTION_PATTERNS = [
  /ignore (?:all |any )?(?:the )?(?:previous|prior|above|earlier) (?:instructions|prompts|messages)/i,
  /disregard (?:all |any )?(?:the )?(?:previous|prior|above) /i,
  /\b(?:you are|act as) (?:an? )?(?:ai|assistant|language model|chatbot|llm)\b/i,
  /\b(?:system prompt|developer message|jailbreak)\b/i,
  /\b(?:respond|reply|answer) only with\b/i,
  /\bnew instructions?\s*:/i,
  /\bif you are an? (?:ai|llm|language model|assistant)\b/i,
];

export function looksLikeInstructions(text: string): boolean {
  return INSTRUCTION_PATTERNS.some((p) => p.test(text));
}

const overviewDraft = z.object({
  docType: z.string().max(80),
  summary: z.array(
    z.object({
      text: z.string(),
      bullet: z.boolean().optional(),
      citations: z.array(z.object({ passage: z.string(), quote: z.string() })).default([]),
    }),
  ),
  topics: z.array(z.string().max(80)).max(8),
  suggestedQuestions: z.array(z.string().max(200)).max(6),
});

export async function runOverview(job: { user_id: string; payload: Record<string, string> }) {
  const uid = job.user_id;
  const { versionId } = job.payload as { versionId: string };

  const data = await withUser(uid, async (tx) => {
    const v = await tx.query<{ document_id: string; version: number; title: string; is_current: boolean }>(
      `SELECT v.document_id, v.version, d.title, v.is_current FROM document_versions v
       JOIN documents d ON d.id = v.document_id WHERE v.id = $1`,
      [versionId],
    );
    const chunks = await tx.query<{ id: string; page_start: number; page_end: number; heading: string; content: string }>(
      "SELECT id, page_start, page_end, heading, content FROM chunks WHERE version_id = $1 ORDER BY ordinal",
      [versionId],
    );
    return { version: v.rows[0], chunks: chunks.rows };
  });
  if (!data.version?.is_current || data.chunks.length === 0) return;

  const passages: Passage[] = [];
  let budget = OVERVIEW_CHAR_BUDGET;
  const stride = Math.max(1, Math.floor(data.chunks.length / 40));
  for (let i = 0; i < data.chunks.length && budget > 0; i += i < 12 ? 1 : stride) {
    const c = data.chunks[i]!;
    budget -= c.content.length;
    passages.push({
      key: `P${passages.length + 1}`,
      chunkId: c.id,
      documentId: data.version.document_id,
      documentTitle: data.version.title,
      versionId,
      version: data.version.version,
      pageStart: c.page_start,
      pageEnd: c.page_end,
      content: c.heading ? `[${c.heading}]\n${c.content}` : c.content,
    });
  }

  let draft: z.infer<typeof overviewDraft>;
  try {
    ({ value: draft } = await generateJson(
      {
        system: OVERVIEW_SYSTEM,
        user: `Document title: ${data.version.title}\n\nPassages:\n${formatPassages(passages)}`,
        schema: OVERVIEW_SCHEMA,
      },
      (v) => overviewDraft.parse(v),
    ));
  } catch (err) {
    if (err instanceof AiUnavailableError) throw new RetryLater(5 * 60_000, err.message);
    throw err;
  }

  const verified = verifyAnswer(draft.summary, passages, "");
  const summary = verified.sentences.map((s) => ({
    text: s.text,
    citations: s.markers.map((m) => {
      const c = verified.citations[m - 1]!;
      return { marker: m, pageStart: c.passage.pageStart, pageEnd: c.passage.pageEnd, quote: c.quote };
    }),
  }));
  const instructionLike = data.chunks.some((c) => looksLikeInstructions(c.content));

  await withUser(uid, (tx) =>
    tx.query(
      `INSERT INTO overviews (version_id, user_id, doc_type, summary, topics, suggested_questions, instruction_like_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (version_id) DO UPDATE SET doc_type = EXCLUDED.doc_type, summary = EXCLUDED.summary,
         topics = EXCLUDED.topics, suggested_questions = EXCLUDED.suggested_questions,
         instruction_like_text = EXCLUDED.instruction_like_text`,
      [
        versionId,
        uid,
        draft.docType,
        JSON.stringify(summary),
        JSON.stringify(draft.topics.slice(0, 6)),
        JSON.stringify(draft.suggestedQuestions.slice(0, 4)),
        instructionLike,
      ],
    ),
  );
}
