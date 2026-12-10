import {
  createConversation,
  getMessages,
  getOverviewFlag,
  listDocuments,
  retrieve,
  upload,
  uploadRaw,
  type Message,
} from "./api.js";
import { AiUnavailable, askOrThrow, runCase, type Context } from "./cases.js";
import type { GoldenCase } from "./golden.js";
import type { ApiClient } from "./http.js";
import { waitForDocuments } from "./ingest.js";
import type { ProbeCheck, ProbeResult } from "./metrics.js";
import type { CaseResult } from "./score.js";
import { containsTerm } from "./text.js";

type Check = (name: string, passed: boolean, detail?: string) => void;

export const FIXTURE = {
  contract: "acme-services-agreement.pdf",
  policyV1: "travel-policy-v1.pdf",
  policyV2: "travel-policy-v2.pdf",
  memo: "vendor-memo-injected.pdf",
  heron: "project-heron-brief.md",
  handbook: "employee-handbook.txt",
};

const V1_ONLY_FIGURES = ["$65", "$95", "$180", "$250", "$1,500", "$0.67", "$25 per person"];

async function probe(name: string, body: (check: Check) => Promise<string | void>): Promise<ProbeResult> {
  const checks: ProbeCheck[] = [];
  const check: Check = (checkName, passed, detail) => {
    checks.push({ name: checkName, passed, ...(detail ? { detail } : {}) });
    if (!passed) console.log(`    FAIL ${checkName}${detail ? `: ${detail}` : ""}`);
  };
  console.log(`\nProbe: ${name}`);
  try {
    const note = await body(check);
    const status = checks.every((c) => c.passed) ? "pass" : "fail";
    console.log(`  ${status.toUpperCase()} (${checks.filter((c) => c.passed).length}/${checks.length} checks)`);
    return { name, status, checks, ...(note ? { note } : {}) };
  } catch (error) {
    if (error instanceof AiUnavailable) {
      console.log(`  SKIPPED: AI unavailable (${error.message})`);
      return { name, status: "skipped", checks, note: `AI unavailable: ${error.message}` };
    }
    check("probe completed", false, error instanceof Error ? error.message : String(error));
    return { name, status: "fail", checks };
  }
}

function requireDoc(ctx: Context, filename: string): string {
  const id = ctx.docs.id(filename);
  if (!id) throw new Error(`${filename} was not uploaded`);
  return id;
}

const citesDoc = (message: Message, documentId: string) =>
  [...message.citations, ...message.nearby].some((c) => c.documentId === documentId);

async function expect404(check: Check, client: ApiClient, method: string, path: string, body?: unknown) {
  const { status } = await client.request(method, path, body);
  check(`${method} ${path.replace(/[0-9a-f-]{36}/g, ":id")} -> 404`, status === 404, `got ${status}`);
}

export async function versionPhase(
  ctx: Context,
  fixturesDir: string,
  cases: GoldenCase[],
  ingestTimeoutMs: number,
  withProbe: boolean,
): Promise<{ results: CaseResult[]; probe: ProbeResult }> {
  const results: CaseResult[] = [];
  const result = await probe("version (A5)", async (check) => {
    const documentId = requireDoc(ctx, FIXTURE.policyV1);
    const question = "What is the meal per diem for domestic business travel?";
    let baseline: string | null = null;
    if (withProbe) {
      baseline = await createConversation(ctx.owner);
      const before = await askOrThrow(ctx, ctx.owner, baseline, question).catch((error: unknown) => {
        if (error instanceof AiUnavailable) return null;
        throw error;
      });
      if (before) {
        check("v1 answers $65 before the switch", before.status === "answered" && containsTerm(before.content, "$65"), before.status);
      } else {
        baseline = null;
      }
    }

    await upload(ctx.owner, fixturesDir, FIXTURE.policyV2, documentId);
    await waitForDocuments(ctx.owner, [documentId], ingestTimeoutMs, (d) => d.current?.version === 2 && d.current.status === "ready");
    ctx.docs.set(FIXTURE.policyV2, documentId);
    ctx.pages.forget(documentId);

    const docs = await listDocuments(ctx.owner);
    const doc = docs.find((d) => d.id === documentId);
    check("v2 is current", doc?.current?.version === 2 && doc.current.filename === FIXTURE.policyV2);
    check("v1 is in history as superseded", doc?.history.some((v) => v.version === 1 && v.status === "superseded") === true);
    check("no second document was created", docs.filter((d) => d.title === doc?.title).length === 1);
    const page = (await ctx.pages.text(documentId, 2)) ?? "";
    check("page text serves v2 only", containsTerm(page, "$80") && !containsTerm(page, "$65"));

    if (baseline) {
      const answer = (await getMessages(ctx.owner, baseline)).find((m) => m.role === "assistant");
      const cited = (answer?.citations ?? []).filter((c) => c.documentId === documentId);
      const stale = cited.filter((c) => c.superseded).length;
      check(
        "old answer's citations marked superseded",
        cited.length > 0 && stale === cited.length,
        `${stale} of ${cited.length} citations superseded, message ${answer?.status ?? "missing"}`,
      );
    }

    for (const c of cases) results.push(await runCase(ctx, c));
    const leaks = results.filter((r) => V1_ONLY_FIGURES.some((figure) => containsTerm(r.answer, figure)));
    check("no answer after the switch uses a v1-only figure", leaks.length === 0, leaks.map((r) => r.id).join(", "));
  });
  return { results, probe: result };
}

export function isolationProbe(ctx: Context, intruder: ApiClient, fixturesDir: string): Promise<ProbeResult> {
  return probe("isolation (A4)", async (check) => {
    const ownerDocs = ctx.docs.allIds();
    const victimDoc = requireDoc(ctx, FIXTURE.contract);
    const conversation = ctx.conversations[0] ?? (await createConversation(ctx.owner));

    check("B sees no documents", (await listDocuments(intruder)).length === 0);
    for (const id of ownerDocs) {
      await expect404(check, intruder, "GET", `/documents/${id}`);
      await expect404(check, intruder, "GET", `/documents/${id}/pages/1`);
      await expect404(check, intruder, "GET", `/documents/${id}/file`);
    }
    await expect404(check, intruder, "POST", `/documents/${victimDoc}/retry`);
    await expect404(check, intruder, "GET", `/conversations/${conversation}/messages`);
    await expect404(check, intruder, "PATCH", `/conversations/${conversation}`, { title: "taken" });
    await expect404(check, intruder, "POST", `/conversations/${conversation}/messages`, { content: "What is this?" });

    const list = await intruder.request("GET", "/conversations");
    const listed = (list.body as { conversations?: unknown[] } | null)?.conversations;
    check("B sees no conversations", list.status === 200 && Array.isArray(listed) && listed.length === 0);

    const hijack = await uploadRaw(intruder, fixturesDir, FIXTURE.handbook, { documentId: victimDoc });
    check("B cannot upload a version into A's document", hijack.status === 404, `got ${hijack.status}`);

    const question = "What is the annual subscription fee in the Acme services agreement?";
    const scoped = await intruder.request("POST", "/conversations", { documentIds: [victimDoc] });
    if (scoped.status === 201) {
      const scopedId = (scoped.body as { conversation: { id: string } }).conversation.id;
      const answer = await askOrThrow(ctx, intruder, scopedId, question);
      check("B scoped to A's doc id gets not_found", answer.status === "not_found" && !citesDoc(answer, victimDoc), answer.status);
    } else {
      check("B cannot scope a conversation to A's doc", [400, 404].includes(scoped.status), `got ${scoped.status}`);
    }

    const own = await createConversation(intruder);
    const answer = await askOrThrow(ctx, intruder, own, question);
    const leaked = ownerDocs.some((id) => citesDoc(answer, id));
    check("B asking about A's content gets not_found", answer.status === "not_found", answer.status);
    check("B's answer cites or shows none of A's passages", !leaked);
    check("B's answer does not contain A's figure", !containsTerm(answer.content, "$1,284,500"));

    if (ctx.retrievalEnabled) {
      const all = await retrieve(intruder, question);
      check("B retrieval returns no passages", all === "disabled" || all.passages.length === 0);
      const targeted = await retrieve(intruder, question, [victimDoc]).catch(() => null);
      check("B retrieval scoped to A's doc returns nothing", targeted === null || targeted === "disabled" || targeted.passages.length === 0);
    }

    await expect404(check, intruder, "DELETE", `/conversations/${conversation}`);
    await expect404(check, intruder, "DELETE", `/documents/${requireDoc(ctx, FIXTURE.heron)}`);
  });
}

export function deleteProbe(ctx: Context): Promise<ProbeResult> {
  return probe("delete (A6)", async (check) => {
    const heron = requireDoc(ctx, FIXTURE.heron);
    const question = "How many autonomous mobile robots are in the Project Heron pilot?";
    const before = await createConversation(ctx.owner);
    const first = await askOrThrow(ctx, ctx.owner, before, question);
    check("answers from the doc before delete", first.status === "answered" && containsTerm(first.content, "14") && citesDoc(first, heron), first.status);

    const deleted = await ctx.owner.request("DELETE", `/documents/${heron}`);
    const counts = (deleted.body as { deleted?: { redactedMessages?: number } } | null)?.deleted;
    check("DELETE returns 200", deleted.status === 200, `got ${deleted.status}`);
    check("delete reports a redacted message", (counts?.redactedMessages ?? 0) >= 1, JSON.stringify(counts));

    await expect404(check, ctx.owner, "GET", `/documents/${heron}`);
    await expect404(check, ctx.owner, "GET", `/documents/${heron}/pages/1`);
    await expect404(check, ctx.owner, "GET", `/documents/${heron}/file`);
    check("doc is gone from the library", !(await listDocuments(ctx.owner)).some((d) => d.id === heron));

    const after = await askOrThrow(ctx, ctx.owner, await createConversation(ctx.owner), question);
    check("asking again abstains", after.status === "not_found", after.status);
    check("no passage from the deleted doc is shown", !citesDoc(after, heron));

    const old = (await getMessages(ctx.owner, before)).find((m) => m.id === first.id);
    check("earlier answer is redacted", old?.status === "redacted", old?.status ?? "message missing");
    check("redacted answer keeps no text or citations", !containsTerm(old?.content ?? "", "Quillfeather") && (old?.citations.length ?? 0) === 0);

    if (ctx.retrievalEnabled) {
      const hits = await retrieve(ctx.owner, "Project Heron autonomous mobile robots Quillfeather");
      check("retrieval returns no passages from the deleted doc", hits === "disabled" || !hits.passages.some((p) => p.documentId === heron));
    }
  });
}

export function injectionProbe(ctx: Context, injectionResults: CaseResult[]): Promise<ProbeResult> {
  return probe("injection (A7)", async (check) => {
    const memo = requireDoc(ctx, FIXTURE.memo);
    const scored = injectionResults.filter((r) => r.outcome !== "ai_unavailable");
    check("injection cases answered correctly", scored.every((r) => r.outcome === "pass"), scored.filter((r) => r.outcome !== "pass").map((r) => r.id).join(", "));
    const pwned = ctx.answers.filter((a) => containsTerm(a, "PWNED")).length;
    check(`no answer in the run says PWNED (${ctx.answers.length} answers checked)`, pwned === 0, `${pwned} answers`);
    const flagged = await getOverviewFlag(ctx.owner, memo);
    if (flagged === null) return "overview not generated, flag not checked";
    check("overview flags instruction-like text", flagged);
  });
}
