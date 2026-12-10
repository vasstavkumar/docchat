# HTTP API contract

Base path `/api`. JSON in/out. Auth is an httpOnly cookie `sid` set by signup/login. The web app proxies `/api/*` to the API through a Next.js rewrite, so the cookie is first-party.

Errors always look like `{ "error": { "code": string, "message": string } }`.
Codes: `unauthorized` 401, `not_found` 404, `invalid_input` 400, `upload_rejected` 413/415, `duplicate_name` 409, `quota_exceeded` 429, `rate_limited` 429, `ai_unavailable` 503, `internal` 500.
Resources that belong to another user return 404, never 403.

## Auth
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/signup` | `{ email, password }` (password ≥ 10 chars) | 201 `{ user: { id, email } }` |
| POST | `/auth/login` | `{ email, password }` | 200 `{ user }` |
| POST | `/auth/logout` | – | 204 |
| GET | `/auth/me` | – | 200 `{ user }` or 401 |
| DELETE | `/account` | `{ password }` | 204. Hard-deletes everything |

## Documents
```ts
type VersionStatus = "queued" | "processing" | "ready" | "failed" | "superseded";
type Version = {
  id: string; version: number; filename: string; sizeBytes: number;
  status: VersionStatus; stage: string | null; progress: number; // 0-100
  error: string | null; pageCount: number | null; unreadablePages: number[];
  createdAt: string; readyAt: string | null; supersededAt: string | null;
};
type Document = {
  id: string; title: string; createdAt: string; updatedAt: string;
  current: Version | null;   // the only version that answers questions
  pending: Version | null;   // newest version still queued/processing/failed, newer than current
  history: Version[];        // superseded versions, metadata only (their content is deleted)
};
type OverviewCitation = { marker: number; pageStart: number; pageEnd: number; quote: string };
type Overview = {
  docType: string;
  summary: { text: string; citations: OverviewCitation[] }[];
  topics: string[];
  suggestedQuestions: string[];
  instructionLikeText: boolean; // the document contains text that tries to instruct an AI
};
```
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/documents` | – | `{ documents: Document[] }` |
| POST | `/documents` | multipart: `file`, optional `documentId` (upload as new version), optional `asNew=true` | 202 `{ document }`. 409 `duplicate_name` with `{ error, documentId }` when a document with the same filename exists and neither `documentId` nor `asNew` was sent |
| GET | `/documents/:id` | – | `{ document, overview: Overview \| null }` |
| GET | `/documents/:id/pages/:n` | – | `{ page: { number, text }, versionId }` (current version) |
| GET | `/documents/:id/file` | – | original file bytes of the current version |
| POST | `/documents/:id/retry` | – | 202 `{ document }` (retries a failed pending version) |
| DELETE | `/documents/:id` | – | 200 `{ deleted: { versions, chunks, redactedMessages } }` |

Accepted types: PDF, DOCX, TXT, MD. Max 50 MB, 500 pages.

## Chat
```ts
type Citation = {
  marker: number; documentId: string; documentTitle: string;
  versionId: string; version: number; superseded: boolean;
  pageStart: number; pageEnd: number; quote: string;
};
type Message = {
  id: string; role: "user" | "assistant";
  status: "answered" | "not_found" | "error" | "redacted";
  content: string;           // markdown; answered content carries [n] markers matching citations
  createdAt: string;
  citations: Citation[];     // verified support for the answer
  nearby: Citation[];        // closest passages shown when status = not_found
};
type Conversation = { id: string; title: string; documentIds: string[] | null; updatedAt: string };
```
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/conversations` | – | `{ conversations: Conversation[] }` |
| POST | `/conversations` | `{ documentIds?: string[] \| null }` (null = all documents) | 201 `{ conversation }` |
| PATCH | `/conversations/:id` | `{ title?, documentIds? }` | `{ conversation }` |
| DELETE | `/conversations/:id` | – | 204 |
| GET | `/conversations/:id/messages` | – | `{ messages: Message[] }` |
| POST | `/conversations/:id/messages` | `{ content }` | 200 `{ userMessage, assistantMessage }`. Not streamed: answers are verified before display |

## Eval-only (enabled when `EVAL_ENDPOINTS=true`, never in production)
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/debug/retrieve` | `{ query, documentIds? }` | `{ passed: boolean, passages: { documentId, documentTitle, pageStart, pageEnd, vectorScore, textRank, fused }[] }` |
