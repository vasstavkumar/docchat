import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { z } from "zod";
import type { ApiClient, ApiResponse } from "./http.js";

const version = z.object({
  id: z.string(),
  version: z.number(),
  filename: z.string(),
  status: z.enum(["queued", "processing", "ready", "failed", "superseded"]),
  stage: z.string().nullable(),
  progress: z.number(),
  error: z.string().nullable(),
});

const documentSchema = z.object({
  id: z.string(),
  title: z.string(),
  current: version.nullable(),
  pending: version.nullable(),
  history: z.array(version),
});

const citation = z.object({
  documentId: z.string(),
  superseded: z.boolean(),
  pageStart: z.number(),
  pageEnd: z.number(),
  quote: z.string(),
});

const diagnostics = z.object({
  reason: z.enum(["gate", "model", "verification"]).nullable().default(null),
  topSimilarity: z.number().nullable().default(null),
  model: z.string().nullable().default(null),
  rewrittenQuestion: z.string().nullable().default(null),
  droppedSentences: z.number().default(0),
  dropReasons: z.array(z.string()).default([]),
  latencyMs: z.number().nullable().default(null),
});

const messageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  status: z.enum(["answered", "not_found", "error", "redacted"]),
  content: z.string(),
  citations: z.array(citation),
  nearby: z.array(citation).default([]),
  model: z.string().nullish(),
  diagnostics: diagnostics.nullish(),
});

const passage = z.object({ documentId: z.string(), pageStart: z.number(), pageEnd: z.number() });

const retrieval = z.object({
  passed: z.boolean(),
  topSimilarity: z.number().nullish(),
  passages: z.array(passage),
});

export type DocumentInfo = z.infer<typeof documentSchema>;
export type Citation = z.infer<typeof citation>;
export type Message = z.infer<typeof messageSchema>;
export type Diagnostics = z.infer<typeof diagnostics>;
export type Retrieval = z.infer<typeof retrieval>;

export class ContractError extends Error {
  readonly status: number;

  constructor(what: string, response: ApiResponse) {
    super(`${what}: unexpected HTTP ${response.status} ${JSON.stringify(response.body)?.slice(0, 300)}`);
    this.status = response.status;
  }
}

function expectStatus(response: ApiResponse, what: string, ...ok: number[]) {
  if (!ok.includes(response.status)) throw new ContractError(what, response);
}

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export async function signUp(client: ApiClient, email: string, password: string): Promise<void> {
  expectStatus(await client.request("POST", "/auth/signup", { email, password }), "signup", 201);
  expectStatus(await client.request("GET", "/auth/me"), "session cookie after signup", 200);
}

export async function deleteAccount(client: ApiClient, password: string): Promise<void> {
  expectStatus(await client.request("DELETE", "/account", { password }), "delete account", 204);
}

async function fileForm(fixturesDir: string, filename: string, fields: Record<string, string>): Promise<FormData> {
  const bytes = await readFile(join(fixturesDir, filename));
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append("file", new Blob([bytes], { type: MIME[extname(filename)] ?? "application/octet-stream" }), filename);
  return form;
}

export async function uploadRaw(
  client: ApiClient,
  fixturesDir: string,
  filename: string,
  fields: Record<string, string> = {},
): Promise<ApiResponse> {
  return client.request("POST", "/documents", await fileForm(fixturesDir, filename, fields));
}

export async function upload(
  client: ApiClient,
  fixturesDir: string,
  filename: string,
  documentId?: string,
): Promise<DocumentInfo> {
  let response = await uploadRaw(client, fixturesDir, filename, documentId ? { documentId } : {});
  if (response.status === 409) {
    const existing = z.object({ documentId: z.string() }).parse(response.body).documentId;
    response = await uploadRaw(client, fixturesDir, filename, { documentId: documentId ?? existing });
  }
  expectStatus(response, `upload ${filename}`, 202);
  return z.object({ document: documentSchema }).parse(response.body).document;
}

export async function listDocuments(client: ApiClient): Promise<DocumentInfo[]> {
  const response = await client.request("GET", "/documents");
  expectStatus(response, "list documents", 200);
  return z.object({ documents: z.array(documentSchema) }).parse(response.body).documents;
}

export async function getOverviewFlag(client: ApiClient, documentId: string): Promise<boolean | null> {
  const response = await client.request("GET", `/documents/${documentId}`);
  expectStatus(response, "get document", 200);
  const body = z
    .object({ overview: z.object({ instructionLikeText: z.boolean() }).nullable() })
    .parse(response.body);
  return body.overview?.instructionLikeText ?? null;
}

export async function createConversation(client: ApiClient, documentIds: string[] | null = null): Promise<string> {
  const response = await client.request("POST", "/conversations", { documentIds });
  expectStatus(response, "create conversation", 201);
  return z.object({ conversation: z.object({ id: z.string() }) }).parse(response.body).conversation.id;
}

export type AskResult =
  | { kind: "message"; message: Message; latencyMs: number }
  | { kind: "ai_unavailable"; status: number; code: string };

export async function ask(client: ApiClient, conversationId: string, content: string): Promise<AskResult> {
  const response = await client.request("POST", `/conversations/${conversationId}/messages`, { content });
  if (response.status === 429 || response.status === 503) {
    const code = z.object({ error: z.object({ code: z.string() }) }).safeParse(response.body);
    return { kind: "ai_unavailable", status: response.status, code: code.success ? code.data.error.code : "unknown" };
  }
  expectStatus(response, "post message", 200);
  const message = z.object({ assistantMessage: messageSchema }).parse(response.body).assistantMessage;
  return { kind: "message", message, latencyMs: response.elapsedMs };
}

export async function getMessages(client: ApiClient, conversationId: string): Promise<Message[]> {
  const response = await client.request("GET", `/conversations/${conversationId}/messages`);
  expectStatus(response, "get messages", 200);
  return z.object({ messages: z.array(messageSchema) }).parse(response.body).messages;
}

export async function retrieve(
  client: ApiClient,
  query: string,
  documentIds?: string[],
): Promise<Retrieval | "disabled"> {
  const response = await client.request("POST", "/debug/retrieve", { query, documentIds });
  if (response.status === 404) return "disabled";
  expectStatus(response, "debug retrieve", 200);
  return retrieval.parse(response.body);
}

export class PageCache {
  private readonly pages = new Map<string, string | null>();

  constructor(private readonly client: ApiClient) {}

  async text(documentId: string, page: number): Promise<string | null> {
    const key = `${documentId}:${page}`;
    if (!this.pages.has(key)) {
      const response = await this.client.request("GET", `/documents/${documentId}/pages/${page}`);
      const body = z.object({ page: z.object({ text: z.string() }) }).safeParse(response.body);
      this.pages.set(key, response.status === 200 && body.success ? body.data.page.text : null);
    }
    return this.pages.get(key) ?? null;
  }

  forget(documentId: string) {
    for (const key of this.pages.keys()) if (key.startsWith(`${documentId}:`)) this.pages.delete(key);
  }
}
