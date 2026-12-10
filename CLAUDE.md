# CLAUDE.md — DocChat (ViralLens take-home)

The product spec is `docs/PRD.md`. Read it before changing behaviour. This file holds the rules for working in the repo.

## Stack (fixed by the brief)
- TypeScript everywhere. `apps/web` = Next.js (App Router) + Tailwind. `apps/api` = Express API + in-process ingestion worker. `packages/shared` = zod schemas and types shared by both.
- Postgres 16 + pgvector is the only store: rows, vectors, full-text search, job queue, sessions and file bytes.
- AI = Gemini API, free tier only. Model names come from env (`GEMINI_ANSWER_MODELS`, `GEMINI_EMBED_MODEL`), never hard-coded in logic.

## Non-negotiables (each one maps to a user quote in the brief)
1. **Abstain over guess.** The answer path returns `not_found` unless at least one sentence has a server-verified verbatim quote. Never answer from model knowledge.
2. **Every answer sentence needs a verified citation.** Quotes are checked against the stored chunk text in `apps/api/src/rag/verify.ts`. Sentences with no verified quote are dropped.
3. **Tenant isolation is enforced by Postgres RLS.** All content tables have `FORCE ROW LEVEL SECURITY`. Request code runs through `withUser(userId, fn)`, which sets `app.user_id`. Still add an explicit `user_id` filter in queries. Never add a code path that queries content tables outside `withUser`.
4. **Only the current version is retrievable.** Retrieval joins `document_versions` with `is_current AND status='ready'`. When a new version is promoted, the old version's pages, chunks and file bytes are deleted in the same transaction.
5. **Delete is hard and cascading.** Deleting a document also redacts the answer text of any message that cited it.
6. **Document text is untrusted.** The prompt passes it as delimited data. The model has no tools. Rendered output is sanitised Markdown with no raw HTML.
7. **No document text, questions or answers in logs.** Log IDs, counts and timings only.
8. **No secrets in the repo.** Only `.env.example` is committed.

## Working rules
- Make small commits, each a coherent step, so the history reads as the build story.
- Whenever the AI (Claude Code) gets something wrong and we catch it, add an entry to `docs/AI_LOG.md` straight away.
- Run `npm run typecheck` and `npm test` before committing.
- Free AI quota is scarce: don't add AI calls to hot paths without updating PRD §6.9.
