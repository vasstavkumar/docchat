import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/ai/gemini.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/ai/gemini.js")>();
  const fakeVector = (text: string) => {
    const v = Array.from({ length: 768 }, (_, i) => Math.sin(i * 0.37 + text.length * 0.01));
    const norm = Math.hypot(...v);
    return v.map((x) => x / norm);
  };
  return {
    ...actual,
    embed: async (texts: { text: string }[]) => texts.map((t) => fakeVector(t.text)),
    embedQuery: async (text: string) => fakeVector(text),
  };
});

const { createApp } = await import("../src/app.js");
const { migrate } = await import("../src/migrate.js");
const { pool, withUser } = await import("../src/db.js");
const { runIngest } = await import("../src/ingest/pipeline.js");

const app = createApp();
const ORIGIN = "http://localhost:3000";

type Agent = ReturnType<typeof request.agent>;

async function signup(): Promise<{ agent: Agent; id: string }> {
  const agent = request.agent(app);
  const email = `user-${crypto.randomUUID()}@example.test`;
  const res = await agent.post("/api/auth/signup").set("Origin", ORIGIN).send({ email, password: "correct horse battery" });
  expect(res.status).toBe(201);
  return { agent, id: res.body.user.id };
}

async function uploadText(agent: Agent, filename: string, text: string, fields: Record<string, string> = {}) {
  let req = agent.post("/api/documents").set("Origin", ORIGIN).attach("file", Buffer.from(text), filename);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req;
}

async function drainJobs(userId: string) {
  const { rows } = await pool.query<{ id: string; payload: Record<string, string> }>(
    "DELETE FROM jobs WHERE user_id = $1 AND kind = 'ingest' RETURNING id, payload",
    [userId],
  );
  for (const job of rows) await runIngest({ user_id: userId, payload: job.payload });
  await pool.query("DELETE FROM jobs WHERE user_id = $1", [userId]);
}

const policyV1 = "Travel Policy\n\nThe daily meal allowance is $65 per day for all domestic travel.\n\nHotels are capped at $180 per night.";
const policyV2 = "Travel Policy\n\nThe daily meal allowance is $80 per day for all domestic travel.\n\nHotels are capped at $210 per night.";

let alice: { agent: Agent; id: string };
let bob: { agent: Agent; id: string };

beforeAll(async () => {
  await migrate(process.env.MIGRATION_DATABASE_URL!);
  alice = await signup();
  bob = await signup();
});

afterAll(async () => {
  await pool.query("DELETE FROM users WHERE email LIKE '%@example.test'");
  await pool.end();
});

describe("auth", () => {
  it("rejects requests without a session", async () => {
    const res = await request(app).get("/api/documents");
    expect(res.status).toBe(401);
  });

  it("does not reveal whether an email exists on login", async () => {
    const res = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email: "nobody@example.test", password: "whatever-123" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("invalid_credentials");
  });

  it("blocks state-changing requests from another origin", async () => {
    const res = await alice.agent.post("/api/conversations").set("Origin", "https://evil.example").send({});
    expect(res.status).toBe(403);
  });
});

describe("tenant isolation", () => {
  let docId: string;
  let conversationId: string;

  beforeAll(async () => {
    const up = await uploadText(alice.agent, "secret-plan.txt", "Project Falcon budget is $4,200,000 for 2026.");
    expect(up.status).toBe(202);
    docId = up.body.document.id;
    await drainJobs(alice.id);
    const conv = await alice.agent.post("/api/conversations").set("Origin", ORIGIN).send({});
    conversationId = conv.body.conversation.id;
  });

  it("hides another user's documents, pages, files and conversations behind 404s", async () => {
    expect((await bob.agent.get("/api/documents")).body.documents).toEqual([]);
    for (const path of [
      `/api/documents/${docId}`,
      `/api/documents/${docId}/pages/1`,
      `/api/documents/${docId}/file`,
      `/api/conversations/${conversationId}/messages`,
    ]) {
      expect((await bob.agent.get(path)).status, path).toBe(404);
    }
    expect((await bob.agent.delete(`/api/documents/${docId}`).set("Origin", ORIGIN)).status).toBe(404);
    expect((await bob.agent.post(`/api/conversations/${conversationId}/messages`).set("Origin", ORIGIN).send({ content: "hi" })).status).toBe(404);
    expect((await uploadText(bob.agent, "x.txt", "new version attempt", { documentId: docId })).status).toBe(404);
  });

  it("enforces isolation in the database even when a query forgets its user filter", async () => {
    const asBob = await withUser(bob.id, (tx) => tx.query("SELECT count(*)::int AS n FROM chunks"));
    expect(asBob.rows[0].n).toBe(0);
    const asAlice = await withUser(alice.id, (tx) => tx.query("SELECT count(*)::int AS n FROM chunks"));
    expect(asAlice.rows[0].n).toBeGreaterThan(0);
    const noTenant = await pool.query("SELECT count(*)::int AS n FROM chunks");
    expect(noTenant.rows[0].n).toBe(0);
  });

  it("refuses writes that claim another user's id", async () => {
    await expect(
      withUser(bob.id, (tx) => tx.query("INSERT INTO documents (user_id, title) VALUES ($1, 'spoof')", [alice.id])),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("versioning", () => {
  it("asks before replacing a same-named document, then serves only the new version", async () => {
    const v1 = await uploadText(alice.agent, "travel-policy.txt", policyV1);
    const docId = v1.body.document.id;
    await drainJobs(alice.id);

    const dup = await uploadText(alice.agent, "travel-policy.txt", policyV2);
    expect(dup.status).toBe(409);
    expect(dup.body.documentId).toBe(docId);

    const v2 = await uploadText(alice.agent, "travel-policy.txt", policyV2, { documentId: docId });
    expect(v2.status).toBe(202);
    expect(v2.body.document.current.version).toBe(1);
    expect(v2.body.document.pending.version).toBe(2);
    await drainJobs(alice.id);

    const doc = (await alice.agent.get(`/api/documents/${docId}`)).body.document;
    expect(doc.current.version).toBe(2);
    expect(doc.history.map((h: { version: number; status: string }) => [h.version, h.status])).toEqual([[1, "superseded"]]);

    const leftovers = await withUser(alice.id, (tx) =>
      tx.query(
        `SELECT (SELECT count(*)::int FROM chunks WHERE version_id = $1) AS chunks,
                (SELECT count(*)::int FROM pages WHERE version_id = $1) AS pages,
                (SELECT count(*)::int FROM files WHERE version_id = $1) AS files`,
        [doc.history[0].id],
      ),
    );
    expect(leftovers.rows[0]).toEqual({ chunks: 0, pages: 0, files: 0 });

    const page = await alice.agent.get(`/api/documents/${docId}/pages/1`);
    expect(page.body.page.text).toContain("$80");
    expect(page.body.page.text).not.toContain("$65");
  });
});

describe("hard delete", () => {
  it("removes every derived row and redacts answers that quoted the document", async () => {
    const up = await uploadText(alice.agent, "memo.txt", "The vendor contract value is $310,000 and renews on 1 March 2027.");
    const docId = up.body.document.id;
    await drainJobs(alice.id);

    const conv = await alice.agent.post("/api/conversations").set("Origin", ORIGIN).send({});
    const conversationId = conv.body.conversation.id;
    await withUser(alice.id, async (tx) => {
      const chunk = await tx.query("SELECT id, version_id FROM chunks WHERE document_id = $1 LIMIT 1", [docId]);
      const msg = await tx.query(
        "INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1, $2, 'assistant', 'The value is $310,000. [1]') RETURNING id",
        [conversationId, alice.id],
      );
      await tx.query(
        `INSERT INTO citations (message_id, user_id, document_id, version_id, chunk_id, kind, marker, page_start, page_end, quote)
         VALUES ($1, $2, $3, $4, $5, 'support', 1, 1, 1, 'The vendor contract value is $310,000')`,
        [msg.rows[0].id, alice.id, docId, chunk.rows[0].version_id, chunk.rows[0].id],
      );
    });

    const del = await alice.agent.delete(`/api/documents/${docId}`).set("Origin", ORIGIN);
    expect(del.status).toBe(200);
    expect(del.body.deleted.redactedMessages).toBe(1);

    const remaining = await withUser(alice.id, (tx) =>
      tx.query(
        `SELECT (SELECT count(*)::int FROM document_versions WHERE document_id = $1) AS versions,
                (SELECT count(*)::int FROM chunks WHERE document_id = $1) AS chunks,
                (SELECT count(*)::int FROM citations WHERE document_id = $1) AS citations,
                (SELECT count(*)::int FROM messages WHERE content LIKE '%310,000%') AS leaked`,
        [docId],
      ),
    );
    expect(remaining.rows[0]).toEqual({ versions: 0, chunks: 0, citations: 0, leaked: 0 });

    const messages = (await alice.agent.get(`/api/conversations/${conversationId}/messages`)).body.messages;
    expect(messages[0].status).toBe("redacted");
    expect(messages[0].content).toBe("");
    expect((await alice.agent.get(`/api/documents/${docId}`)).status).toBe(404);
  });

  it("deletes the whole account and everything in it", async () => {
    const carol = await signup();
    await uploadText(carol.agent, "notes.txt", "Carol's private notes about the merger timeline.");
    await drainJobs(carol.id);
    const res = await carol.agent.delete("/api/account").set("Origin", ORIGIN).send({ password: "correct horse battery" });
    expect(res.status).toBe(204);
    const left = await pool.query("SELECT count(*)::int AS n FROM users WHERE id = $1", [carol.id]);
    expect(left.rows[0].n).toBe(0);
    const owned = await withUser(carol.id, (tx) => tx.query("SELECT count(*)::int AS n FROM documents"));
    expect(owned.rows[0].n).toBe(0);
    expect((await carol.agent.get("/api/auth/me")).status).toBe(401);
  });
});
