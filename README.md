# DocChat: chat with your documents

Upload contracts, policies, manuals and reports, then ask questions in plain language. Every sentence in an answer comes with a verbatim quote from your documents, checked by the server before you see it. If the documents don't contain the answer, DocChat says so instead of guessing.

- **Live:** https://docchat-iota.vercel.app
- **Run locally:** `cp .env.example .env`, add a free `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com), then `docker compose up --build` and open http://localhost:3000
- **Spec:** [`docs/PRD.md`](docs/PRD.md) · **API:** [`docs/API.md`](docs/API.md) · **Evals:** [`eval/README.md`](eval/README.md) · **AI setup:** [`docs/AI_LOG.md`](docs/AI_LOG.md)

---

## What the early users asked for, and what that became

| What users said | What DocChat does |
|---|---|
| "A wrong answer is worse than no answer, and I need to see where each answer came from." | Answers are built sentence by sentence, and each sentence must carry a quote from a passage. The server checks every quote against the stored text and every number against its quote, and **drops anything that doesn't match**. If nothing survives, you get "not found" plus the closest passages. Click any `[n]` to see the quote highlighted on its page. |
| "My documents are private. Nobody else should ever see them, or anything taken from them." | Postgres **row-level security** on every content table, with `FORCE` on, and an app database role that can't bypass it (the API refuses to start otherwise). Another user's IDs return 404. Logs contain IDs and timings only, never text. |
| "I often upload a newer version … can't have answers coming from the old one." | Uploading a file with the same name asks "new version or separate document?". The old version keeps answering until the new one is fully indexed. The switch then happens **in one transaction**, which also deletes the old version's text, chunks and file. |
| "My files are long PDFs full of tables." | Layout-aware PDF parsing rebuilds tables as Markdown from text positions. It handles borderless tables, wrapped cells, spanning headers, tables that continue across pages and rotated pages, with no AI call, so it can't invent numbers. A 300-page PDF parses in about 1 second. Table chunks repeat the caption and header. |
| "Half my documents were written by other people." | Each document gets an overview (type, cited summary, topics, suggested questions). Document text is treated as **untrusted**: it is delimited in prompts, the model has no tools, output is sanitised Markdown, and documents that contain AI-directed instructions are flagged. |
| "When I delete something, I expect it to be gone." | Hard delete in one transaction: file, all versions, pages, chunks and embeddings, the overview, and **the text of any chat answer that quoted it** (shown as "removed because its source was deleted"). Account deletion removes everything. |

## How it works

```
Next.js (Vercel) ──/api rewrite, first-party cookie──▶ Express API (Render)
                                                         ├─ auth, documents, conversations
                                                         ├─ in-process job worker (ingest, overview)
                                                         └─ Postgres 16 + pgvector (Neon)
                                                              rows · vectors · full-text · jobs · sessions · files
                                                         Gemini API (free tier): answers, embeddings
```

**Ingestion** (background job, progress shown live):
1. Parse pages (pdfjs positions → lines → tables/headings).
2. Chunk by structure (about 500 tokens; tables split by row with the header repeated).
3. Embed in batches (`gemini-embedding-001`, 768 dimensions).
4. Promote the new version atomically.
5. Write the overview.

**Answering** (`apps/api/src/rag/`):
1. **Follow-ups** ("and in Q3?") are rewritten into a standalone question using the conversation. If the rewrite fails, the question is combined with the previous one instead.
2. **Hybrid retrieval:** pgvector cosine plus Postgres full-text, merged with reciprocal rank fusion, limited to the user's current, ready versions.
3. **Gate:** if the best match is below a calibrated similarity threshold, return "not found" **without calling the model**. That is fast, free, and avoids a guess.
4. **Generate** structured JSON: sentences, each with `{passage, quote}` citations. Temperature 0, and the prompt says passages are untrusted.
5. **Verify** (`verify.ts`): each quote must appear in its passage (normalised for whitespace, typographic quotes and table pipes; `...` elisions are allowed only in order). Each number in a sentence must come from its quotes or from the question. Failing sentences are dropped.
6. Persist the answer, its citations and a diagnostics trace: which layer abstained, top similarity, model, drop reasons, latency.

## Evaluation

`npm run eval` runs the whole product over HTTP against fixture documents written for this project: a services agreement, an annual report with multi-page tables, two travel-policy versions, a memo containing a prompt injection, a handbook, a DOCX and a Markdown brief. It has 49 golden cases across fact, table, multi-hop, unanswerable, near-miss, version, injection and follow-up questions, plus isolation, versioning and deletion probes. `--calibrate` runs retrieval only and recommends the abstention threshold from the data. Details are in [`eval/README.md`](eval/README.md).

**Latest full run** (10 Dec 2026, free tiers, full report in [`eval/REPORT.md`](eval/REPORT.md)):

| Metric | Result | Target |
|---|---|---|
| Answerable questions correct | **100%** (38/38) | ≥ 90% |
| Unanswerable questions declined (incl. 5 near-misses) | **100%** (11/11) | ≥ 95% |
| Citations whose quote is on the cited page (re-checked by the harness) | **100%** (52/52) | 100% |
| Retrieval recall@8 / MRR | **100%** / 0.90 | |
| Isolation (34 checks), version, delete, injection probes | **all pass** | pass |
| Latency p50 / p95 | 5.1 s / 19.8 s | |

Read these numbers honestly. The golden set is 49 cases over documents written for this project, so it is a regression suite, not a benchmark. An earlier full run scored 94.7% on answerable questions: two table answers came from fallback models that restated a figure ("$129.8 million" instead of "129,843 thousand"), and the verifier correctly rejected them. That led to the one-shot repair pass ([`answer.ts`](apps/api/src/rag/answer.ts)), which is covered by tests. p95 latency reflects free-tier overload retries; with the primary model healthy, answers take 1–3 s.

`npm test` runs 53 unit and integration tests against a real Postgres. AI is mocked, so they cost no quota. They cover the verifier, parsing and tables, chunking, cross-tenant isolation at both the HTTP and SQL level, version promotion and hard delete. CI runs typecheck, tests, build and gitleaks.

## Decisions and trade-offs

- **Verify instead of trusting the model.** Asking a model to cite is not the same as it citing correctly. The verifier is deterministic code, so the guarantee doesn't depend on which model is answering, and model fallback is safe. The cost: some correct answers are dropped as "not found", for example sentences that compute a total the document doesn't state. That's deliberate.
- **No token streaming.** We can't show a sentence before it's checked. Users see staged progress ("Searching…", "Checking every sentence against the source…") and then a verified answer. With the fast model, answers typically take 1–3 s.
- **One Postgres for everything.** Rows, vectors, full-text, jobs, sessions and files all live in it. One transaction can promote a version or delete a document together with every derived artifact, and one RLS policy layer covers all of it. There's no second vector store that could keep orphaned copies. The cost is scale, which is fine at this stage.
- **Tables parsed in code, not by a vision model.** It costs no quota, is fast and is deterministic, and it can't hallucinate a cell. The cost is layouts it can't reconstruct (see risks).
- **Free models, chosen by measurement.** I benchmarked the free Gemini models. `gemini-3.5-flash-lite` answered in 0.5–1 s, while `gemini-3.5-flash` took 8–90 s under load, and one call hung for 5 minutes. The default is a fallback chain of six free models, each with its own daily quota (3.5-flash-lite → 3.1-flash-lite → gemma-4-26b → 3.5-flash → gemma-4-31b → 3.8-flash) with a 25 s per-call timeout, a total time budget per question, one jittered retry on overload, a circuit breaker that skips overloaded models for 30 s (2 min after a timeout), and quota-exhausted models are skipped until Google's reported reset time.
- **A second free provider as a fallback.** Free Gemini models were overloaded or out of daily quota for long stretches during development. Any OpenAI-compatible API (Groq by default) can be added with `FALLBACK_API_KEY`, and it is used only after every Gemini model fails. Because every answer passes the same verifier, a different model can change the wording but never the trust guarantee.
- **Quota as a design constraint.** One generation call per question, plus one only for follow-ups. Zero calls when the gate abstains. One per document for the overview. Batched embeddings that wait out rate limits. Per-user daily caps on questions and pages.
- **Old versions keep metadata only.** Users asked never to get answers from an old version. Deleting its content outright makes that structural rather than a filter that could be forgotten, and makes deletion simpler.
- **Request/response, not WebSockets.** Answers aren't streamed, and polling document progress every 2 s works through proxies and on hosts that sleep.

## What I chose not to build (and why)

| Not built | Why |
|---|---|
| OCR for scanned PDFs | Unreadable pages are detected and shown to the user. OCR through vision models would spend the free quota and adds a source of hallucination. It's the next thing to add, with number checks. |
| Sharing, teams | It changes the privacy model, and Q2 promises single-owner isolation. Sharing needs its own design. |
| Answers from general knowledge | Contradicts "a wrong answer is worse than no answer". |
| Spreadsheets, PPTX, images | Each needs its own parser and table semantics. PDFs were the stated pain. |
| Re-ranking model, agentic multi-step retrieval | More latency and quota. Hybrid retrieval plus the verifier gave a better trust/cost ratio for v1. |
| Email verification, password reset, 2FA, SSO | Not needed to prove the core. Listed under risks. |

## Biggest risks

1. **Free-tier privacy.** Google may use content sent through the *unpaid* Gemini API to improve its products, and it may be reviewed by humans. That conflicts with Q2. It's acceptable for a demo and **a blocker for real users**. Switching to a paid key is a one-line config change, or embeddings can move to a local model.
2. **Grounded but wrong.** A verified quote proves the words exist, not that the sentence interprets them correctly (wrong row, missed negation, conditions). Number checks and short quotes limit this but don't eliminate it.
3. **Table reconstruction limits.** Tables whose column layout changes across pages, deeply nested headers, and text drawn as images can produce misaligned cells.
4. **Free quota exhaustion and overload.** Shared daily limits can run out during heavy use. The app degrades with a clear message and never shows a half-checked answer, but it can't answer until the quota recovers.
5. **Prompt injection.** Impact is limited (no tools, verified quotes, sanitised output), but an injected document could still bias the wording of an answer.
6. **Deletion beyond our database.** Database backups and provider-side retention outlive a delete for their retention windows.
7. **Account security.** No email verification or 2FA. Account takeover means document exposure.
8. **Threshold drift.** The abstention threshold is calibrated on our eval set. Very different document types may need recalibration, which the diagnostics trace and `--calibrate` support.

## Running it

**Docker (one command):** `docker compose up --build` starts Postgres with pgvector, the API (migrations run on boot, worker in-process) and the web app on :3000.

**Development:**
```bash
npm install
docker compose up db -d
npm run dev --workspace apps/api      # :4000
npm run dev --workspace apps/web      # :3000
npm test                               # unit + integration (needs the db container)
EVAL_ENDPOINTS=true npm run dev --workspace apps/api   # then, in another shell:
npm run eval                           # full end-to-end eval (uses Gemini quota)
npm run eval -- --calibrate            # retrieval-only threshold calibration
```

**Deploy (all free tiers):**
1. **Neon:** create a project, run `infra/neon-setup.sql`, then copy two connection strings: the owner one for `MIGRATION_DATABASE_URL`, and `docchat_app` for `DATABASE_URL`. Both need `?sslmode=require`.
2. **Render:** create a new Blueprint from this repo (`render.yaml`). Set `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `GEMINI_API_KEY`, and `WEB_ORIGIN` (your Vercel URL).
3. **Vercel:** import the repo with root directory `apps/web` and set `API_ORIGIN` to the Render URL.
4. **Optional:** set the repo variable `API_HEALTH_URL` so `keepalive.yml` stops the free API from sleeping.

## Repo map

```
apps/api/src
  auth.ts             sessions (argon2id, HMAC'd tokens), account deletion
  documents.ts        upload, versions, pages, file, hard delete
  conversations.ts    chat endpoints, daily caps, diagnostics
  ingest/             parse.ts, pdf.ts, tables.ts, chunk.ts, pipeline.ts
  rag/                retrieve.ts, prompts.ts, answer.ts, verify.ts, overview.ts
  ai/gemini.ts        model fallback, timeouts, circuit breaker, batched embeddings
  migrations/         schema + RLS policies
apps/web              Next.js app (library, chat, citation panel)
eval/                 fixtures, golden set, end-to-end harness, report
```
