# AI setup and log

## Setup
- **Tool:** Claude Code (CLI). One lead session owned the architecture, the API core and every commit. Three parallel sub-agents built clearly separated parts: the web app (`apps/web`), the parsing layer (`apps/api/src/ingest/{parse,pdf,tables,chunk}.ts`) and the eval harness (`eval/`). Each was briefed against a written contract ([`docs/API.md`](API.md), exact function signatures) and owned its files only.
- **Project rules:** [`CLAUDE.md`](../CLAUDE.md) turns the six user quotes into non-negotiables (abstain over guess, verified citations, RLS, current-version-only, hard delete, untrusted documents), so the AI can't trade them away while "simplifying".
- **Spec first:** [`docs/PRD.md`](PRD.md) was written and reviewed before any code.
- **Runtime prompts** the product sends to the models are in [`apps/api/src/rag/prompts.ts`](../apps/api/src/rag/prompts.ts).

## Main prompts that drove the build
1. "Understand this assignment properly and make a proper PRD." This produced `docs/PRD.md`, with each user quote mapped to a requirement and to how a reviewer would test it.
2. "Use free Gemini models for answers and embeddings; deploy on free tiers." This led to the server-side citation verifier (no provider citation feature needed) and the free-tier budget section in the PRD.
3. "Think as a senior AI engineer about the whole system." This added answer diagnostics, data-driven gate calibration and query rewriting for follow-ups.
4. "Be careful with rate limits; benchmark properly." This led to the model benchmark, per-question time budgets, the circuit breaker, a wider model chain and the fallback provider.
5. Per-agent briefs (web, parsing, evals): scope, owned files, exact contract, style rules ("no unnecessary comments"), and how to verify before reporting.

## Where the AI was wrong, and how we caught it

### 1. The AI reported a bug in the product, but its own test questions were wrong (the one to remember)
In the first end-to-end run, the AI asked the annual report "What was the revenue for EMEA in Q3 2025?" and "How many employees are in Engineering?". Both came back "not found", and the AI concluded the table pipeline was broken ("two false abstentions, the most important bug"). It started planning prompt and parsing changes.

**How we caught it:** before changing anything, we pulled the stored chunks for pages 5 and 8 straight from Postgres. The tables had been rebuilt perfectly, and the regions are Northeast, Midwest, West, South and Online. **There is no EMEA, and no Engineering department (it's "Technology").** The system had correctly refused to invent answers. "Fixing" it would have taught the model to guess, the exact failure user Q1 warns about. Both questions became adversarial near-miss cases in the golden set (`near-legal-headcount`, `near-canada-region` follow the same pattern).

**Lesson:** check the data before you trust the diagnosis, including the AI's own diagnosis.

### 2. The AI picked the slow model as the default
The first draft made `gemini-3.5-flash` primary because it sounded like the better model. The first live smoke test took 22–78 s per answer. A benchmark across the free models showed `gemini-3.5-flash-lite` at 0.5–1 s, while flash took 8–91 s under load, and one call hung for 5 minutes. The default chain was reordered, and per-call timeouts and a total time budget were added. Correctness comes from the verifier, not from model size, so the fast model is the right primary.

### 3. The calibration script's "recommended" threshold would have hurt users
The eval harness (AI-written) recommended `RETRIEVAL_MIN_SIMILARITY = 0.711` because it maximised abstention F1 on our small set. Reading the distribution showed answerable questions as low as 0.631. A 0.711 gate would have declined real questions to catch near-misses, which similarity can't separate anyway ("Canada region" scored 0.79). We chose 0.60: a coarse off-topic filter, with near-misses left to the model's `not_found` and the verifier. The data is in [`calibration-2026-12-10.md`](calibration-2026-12-10.md).

### 4. Smaller ones
- **Retired model name.** The fallback default `llama-3.3-70b-versatile` came from the AI's memory. Listing the provider's models showed it had been retired; it was replaced with models that exist today.
- **Arguments silently dropped.** The root `npm run eval -- --calibrate` didn't forward flags to the workspace script, so a "cheap calibration" actually started a full, quota-spending run. Caught by noticing answer-generation calls in the API log during a retrieval-only run. Fixed by forwarding arguments (`-- `) in the root scripts.
- **Shell quirk in the AI's own probe.** zsh read `$m:generateContent` as a variable modifier, so every model "returned empty". Caught by reproducing one call by hand; fixed with `${m}`.
- **Tests leaking into a live worker.** Integration tests created jobs that a running dev worker picked up, spending real AI quota on throwaway documents. Caught in the logs; tests and the dev worker are now never run against the same database at the same time, and CI runs without a worker.
