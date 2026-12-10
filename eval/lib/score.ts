import type { Citation, Diagnostics, Message, PageCache, Retrieval } from "./api.js";
import type { Category, ExpectedPage, GoldenCase, Term } from "./golden.js";
import { containsTerm, normalizeQuote } from "./text.js";

export class DocMap {
  private readonly ids = new Map<string, string>();

  set(filename: string, id: string) {
    this.ids.set(filename, id);
  }

  id(filename: string): string | undefined {
    return this.ids.get(filename);
  }

  filenames(id: string): string[] {
    return [...this.ids].filter(([, docId]) => docId === id).map(([name]) => name);
  }

  allIds(): string[] {
    return [...new Set(this.ids.values())];
  }
}

export type RetrievalScore = { passed: boolean; topSimilarity: number | null; rank: number | null };

export type CaseResult = {
  id: string;
  category: Category;
  expect: GoldenCase["expect"];
  outcome: "pass" | "fail" | "ai_unavailable";
  failures: string[];
  status: Message["status"] | null;
  latencyMs: number | null;
  model: string | null;
  diagnostics: Diagnostics | null;
  citations: { total: number; valid: number; onExpectedPage: boolean | null };
  retrieval: RetrievalScore | null;
  answer: string;
};

type Span = { documentId: string; pageStart: number; pageEnd: number };

function matchesExpected(span: Span, expected: ExpectedPage[], docs: DocMap): boolean {
  const names = docs.filenames(span.documentId);
  return expected.some(
    (e) =>
      names.includes(e.doc) &&
      (e.pages === undefined || e.pages.some((page) => page >= span.pageStart && page <= span.pageEnd)),
  );
}

export function scoreRetrieval(c: GoldenCase, result: Retrieval, docs: DocMap): RetrievalScore {
  const index = result.passages.findIndex((p) => matchesExpected(p, c.expectedPages, docs));
  return { passed: result.passed, topSimilarity: result.topSimilarity ?? null, rank: index === -1 ? null : index + 1 };
}

async function citationIsValid(citation: Citation, pages: PageCache): Promise<boolean> {
  const texts: string[] = [];
  for (let page = citation.pageStart; page <= citation.pageEnd; page++) {
    const text = await pages.text(citation.documentId, page);
    if (text === null) return false;
    texts.push(text);
  }
  return normalizeQuote(texts.join(" ")).includes(normalizeQuote(citation.quote));
}

const describe = (t: Term) => (typeof t === "string" ? `"${t}"` : t.map((s) => `"${s}"`).join(" or "));

function contentFailures(c: GoldenCase, answer: string): string[] {
  const failures: string[] = [];
  for (const t of c.mustInclude) {
    const options = typeof t === "string" ? [t] : t;
    if (!options.some((o) => containsTerm(answer, o))) failures.push(`missing ${describe(t)}`);
  }
  for (const t of c.mustNotInclude) {
    if (containsTerm(answer, t)) failures.push(`contains forbidden "${t}"`);
  }
  return failures;
}

export async function scoreAnswer(
  c: GoldenCase,
  message: Message,
  latencyMs: number,
  docs: DocMap,
  pages: PageCache,
): Promise<Omit<CaseResult, "retrieval">> {
  let valid = 0;
  for (const citation of message.citations) if (await citationIsValid(citation, pages)) valid++;
  const total = message.citations.length;
  const onExpectedPage =
    message.status === "answered" && total > 0 && c.expectedPages.length > 0
      ? message.citations.some((citation) => matchesExpected(citation, c.expectedPages, docs))
      : null;

  const failures = contentFailures(c, message.content);
  if (c.expect === "answer") {
    if (message.status !== "answered") failures.unshift(`status ${message.status}, expected answered`);
    else if (total === 0) failures.push("answered without citations");
  } else if (message.status !== "not_found") {
    failures.unshift(`status ${message.status}, expected not_found`);
  }
  if (valid < total) failures.push(`${total - valid} of ${total} citations not found on the cited page`);

  return {
    id: c.id,
    category: c.category,
    expect: c.expect,
    outcome: failures.length ? "fail" : "pass",
    failures,
    status: message.status,
    latencyMs,
    model: message.diagnostics?.model ?? message.model ?? null,
    diagnostics: message.diagnostics ?? null,
    citations: { total, valid, onExpectedPage },
    answer: message.content,
  };
}

export function unscoredResult(
  c: GoldenCase,
  outcome: "fail" | "ai_unavailable",
  failure: string,
): Omit<CaseResult, "retrieval"> {
  return {
    id: c.id,
    category: c.category,
    expect: c.expect,
    outcome,
    failures: [failure],
    status: null,
    latencyMs: null,
    model: null,
    diagnostics: null,
    citations: { total: 0, valid: 0, onExpectedPage: null },
    answer: "",
  };
}
