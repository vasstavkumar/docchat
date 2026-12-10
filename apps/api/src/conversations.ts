import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { AiUnavailableError } from "./ai/gemini.js";
import { requireUser, userId } from "./auth.js";
import { config } from "./config.js";
import { withUser, type Tx } from "./db.js";
import { HttpError, notFound } from "./errors.js";
import { logger } from "./logger.js";
import { answerQuestion, type Outcome } from "./rag/answer.js";

type CitationRow = {
  message_id: string;
  kind: "support" | "nearby";
  marker: number;
  document_id: string;
  title: string;
  version_id: string;
  version: number;
  is_current: boolean;
  page_start: number;
  page_end: number;
  quote: string;
};

type MessageRow = {
  id: string;
  role: "user" | "assistant";
  status: string;
  content: string;
  diagnostics: Record<string, unknown> | null;
  latency_ms: number | null;
  created_at: Date;
};

const documentIdsSchema = z.array(z.string().uuid()).max(200).nullable();

function serializeConversation(c: { id: string; title: string; document_ids: string[] | null; updated_at: Date }) {
  return { id: c.id, title: c.title, documentIds: c.document_ids, updatedAt: c.updated_at };
}

async function loadConversation(tx: Tx, uid: string, id: string) {
  const { rows } = await tx.query<{ id: string; title: string; document_ids: string[] | null; updated_at: Date }>(
    "SELECT id, title, document_ids, updated_at FROM conversations WHERE id = $1 AND user_id = $2",
    [id, uid],
  );
  if (!rows[0]) throw notFound("Conversation not found");
  return rows[0];
}

async function loadMessages(tx: Tx, uid: string, conversationId: string, onlyIds?: string[]) {
  const messages = await tx.query<MessageRow>(
    `SELECT id, role, status, content, diagnostics, latency_ms, created_at FROM messages
     WHERE conversation_id = $1 AND user_id = $2 AND ($3::uuid[] IS NULL OR id = ANY($3))
     ORDER BY created_at, role DESC`,
    [conversationId, uid, onlyIds ?? null],
  );
  const citations = await tx.query<CitationRow>(
    `SELECT c.message_id, c.kind, c.marker, c.document_id, d.title, c.version_id, v.version, v.is_current,
            c.page_start, c.page_end, c.quote
     FROM citations c
     JOIN documents d ON d.id = c.document_id
     JOIN document_versions v ON v.id = c.version_id
     WHERE c.user_id = $1 AND c.message_id = ANY($2)
     ORDER BY c.kind, c.marker`,
    [uid, messages.rows.map((m) => m.id)],
  );
  const toCitation = (c: CitationRow) => ({
    marker: c.marker,
    documentId: c.document_id,
    documentTitle: c.title,
    versionId: c.version_id,
    version: c.version,
    superseded: !c.is_current,
    pageStart: c.page_start,
    pageEnd: c.page_end,
    quote: c.quote,
  });
  return messages.rows.map((m) => ({
    id: m.id,
    role: m.role,
    status: m.status,
    content: m.content,
    createdAt: m.created_at,
    diagnostics: m.role === "assistant" && m.diagnostics ? { ...m.diagnostics, latencyMs: m.latency_ms } : null,
    citations: citations.rows.filter((c) => c.message_id === m.id && c.kind === "support").map(toCitation),
    nearby: citations.rows.filter((c) => c.message_id === m.id && c.kind === "nearby").map(toCitation),
  }));
}

function excerpt(text: string, max = 320) {
  const clean = text.replace(/^\[[^\]]*\]\n/, "").replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

async function saveAssistant(tx: Tx, uid: string, conversationId: string, outcome: Outcome, latencyMs: number) {
  const content = outcome.status === "answered" ? outcome.content : "";
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO messages (conversation_id, user_id, role, status, content, model, latency_ms, diagnostics)
     VALUES ($1, $2, 'assistant', $3, $4, $5, $6, $7) RETURNING id`,
    [conversationId, uid, outcome.status, content, outcome.model, latencyMs, JSON.stringify(outcome.diagnostics)],
  );
  const messageId = rows[0]!.id;
  const cites =
    outcome.status === "answered"
      ? outcome.citations.map((c) => ({ kind: "support", marker: c.marker, p: c.passage, quote: c.quote }))
      : outcome.nearby.map((p, i) => ({ kind: "nearby", marker: i + 1, p, quote: excerpt(p.content) }));
  for (const c of cites) {
    await tx.query(
      `INSERT INTO citations (message_id, user_id, document_id, version_id, chunk_id, kind, marker, page_start, page_end, quote)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [messageId, uid, c.p.documentId, c.p.versionId, c.p.chunkId, c.kind, c.marker, c.p.pageStart, c.p.pageEnd, c.quote],
    );
  }
  return messageId;
}

function titleFrom(question: string) {
  const t = question.replace(/\s+/g, " ").trim();
  return t.length <= 60 ? t : `${t.slice(0, 57).replace(/\s+\S*$/, "")}…`;
}

const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user?.id ?? "anonymous",
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: "rate_limited", message: "You're asking very quickly. Wait a moment and try again." } });
  },
});

export const conversationsRouter = Router();
conversationsRouter.use(requireUser);

conversationsRouter.get("/conversations", async (req, res) => {
  const uid = userId(req);
  const { rows } = await withUser(uid, (tx) =>
    tx.query(
      "SELECT id, title, document_ids, updated_at FROM conversations WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100",
      [uid],
    ),
  );
  res.json({ conversations: rows.map(serializeConversation) });
});

conversationsRouter.post("/conversations", async (req, res) => {
  const uid = userId(req);
  const { documentIds } = z.object({ documentIds: documentIdsSchema.optional() }).parse(req.body ?? {});
  const conversation = await withUser(uid, async (tx) => {
    const { rows } = await tx.query(
      "INSERT INTO conversations (user_id, document_ids) VALUES ($1, $2) RETURNING id, title, document_ids, updated_at",
      [uid, documentIds?.length ? documentIds : null],
    );
    return rows[0];
  });
  res.status(201).json({ conversation: serializeConversation(conversation) });
});

conversationsRouter.patch("/conversations/:id", async (req, res) => {
  const uid = userId(req);
  const body = z
    .object({ title: z.string().trim().min(1).max(120).optional(), documentIds: documentIdsSchema.optional() })
    .parse(req.body ?? {});
  const conversation = await withUser(uid, async (tx) => {
    const current = await loadConversation(tx, uid, req.params.id as string);
    const { rows } = await tx.query(
      `UPDATE conversations SET title = $3, document_ids = $4, updated_at = now()
       WHERE id = $1 AND user_id = $2 RETURNING id, title, document_ids, updated_at`,
      [
        current.id,
        uid,
        body.title ?? current.title,
        body.documentIds === undefined ? current.document_ids : body.documentIds?.length ? body.documentIds : null,
      ],
    );
    return rows[0];
  });
  res.json({ conversation: serializeConversation(conversation) });
});

conversationsRouter.delete("/conversations/:id", async (req, res) => {
  const uid = userId(req);
  const { rowCount } = await withUser(uid, (tx) =>
    tx.query("DELETE FROM conversations WHERE id = $1 AND user_id = $2", [req.params.id, uid]),
  );
  if (!rowCount) throw notFound("Conversation not found");
  res.status(204).end();
});

conversationsRouter.get("/conversations/:id/messages", async (req, res) => {
  const uid = userId(req);
  const messages = await withUser(uid, async (tx) => {
    await loadConversation(tx, uid, req.params.id as string);
    return loadMessages(tx, uid, req.params.id as string);
  });
  res.json({ messages });
});

conversationsRouter.post("/conversations/:id/messages", askLimiter, async (req, res) => {
  const uid = userId(req);
  const conversationId = req.params.id as string;
  const { content } = z.object({ content: z.string().trim().min(1, "Ask a question").max(2000) }).parse(req.body ?? {});

  const context = await withUser(uid, async (tx) => {
    const conversation = await loadConversation(tx, uid, conversationId);
    const usage = await tx.query<{ questions: number }>(
      `INSERT INTO usage_daily (user_id, day, questions) VALUES ($1, current_date, 1)
       ON CONFLICT (user_id, day) DO UPDATE SET questions = usage_daily.questions + 1 RETURNING questions`,
      [uid],
    );
    if ((usage.rows[0]?.questions ?? 0) > config.MAX_QUESTIONS_PER_DAY) {
      throw new HttpError(429, "quota_exceeded", "You've reached today's question limit. It resets at midnight UTC.");
    }
    const history = await tx.query<{ role: string; status: string; content: string }>(
      `SELECT role, status, content FROM messages WHERE conversation_id = $1 AND user_id = $2
       ORDER BY created_at DESC, role DESC LIMIT 6`,
      [conversationId, uid],
    );
    const user = await tx.query<{ id: string }>(
      "INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1, $2, 'user', $3) RETURNING id",
      [conversationId, uid, content],
    );
    const isFirst = history.rows.length === 0;
    await tx.query("UPDATE conversations SET updated_at = now(), title = CASE WHEN $3 THEN $4 ELSE title END WHERE id = $1 AND user_id = $2", [
      conversationId,
      uid,
      isFirst,
      titleFrom(content),
    ]);
    return { conversation, history: history.rows.reverse(), userMessageId: user.rows[0]!.id };
  });

  const turns: { question: string; answer: string }[] = [];
  for (let i = 0; i < context.history.length - 1; i++) {
    const q = context.history[i]!;
    const a = context.history[i + 1]!;
    if (q.role === "user" && a.role === "assistant" && a.status === "answered") {
      turns.push({ question: q.content, answer: a.content.replace(/\s*\[\d+\]/g, "") });
    }
  }

  const started = Date.now();
  let outcome: Outcome;
  try {
    outcome = await answerQuestion({ userId: uid, question: content, documentIds: context.conversation.document_ids, history: turns });
  } catch (err) {
    const unavailable = err instanceof AiUnavailableError;
    if (!unavailable) logger.error("answer failed", { name: err instanceof Error ? err.name : "unknown" });
    await withUser(uid, (tx) =>
      tx.query(
        "INSERT INTO messages (conversation_id, user_id, role, status, content) VALUES ($1, $2, 'assistant', 'error', '')",
        [conversationId, uid],
      ),
    );
    if (unavailable) {
      throw new HttpError(503, "ai_unavailable", "The free AI quota is busy or used up right now. Your documents are safe; try again in a minute.");
    }
    throw err;
  }
  const latency = Date.now() - started;
  logger.info("answer", { status: outcome.status, reason: outcome.diagnostics.reason, ms: latency });

  const messages = await withUser(uid, async (tx) => {
    const assistantId = await saveAssistant(tx, uid, conversationId, outcome, latency);
    return loadMessages(tx, uid, conversationId, [context.userMessageId, assistantId]);
  });
  res.json({
    userMessage: messages.find((m) => m.role === "user"),
    assistantMessage: messages.find((m) => m.role === "assistant"),
  });
});
