# AI setup and log

## Setup
- **Tool:** Claude Code (CLI), used for the PRD, the scaffolding and most of the implementation. A human reviewed every step and made the product decisions.
- **Project rules:** [`CLAUDE.md`](../CLAUDE.md). It encodes the six user quotes as non-negotiables, so the AI can't trade them away while "simplifying".
- **Main prompts:** see the "Prompts" section below. The runtime prompts the product sends to Gemini are in `apps/api/src/rag/prompts.ts`.

## Prompts used to drive the build
1. "Understand this assignment properly and make a proper PRD." Output: `docs/PRD.md`.
2. "Use Gemini free models for answers and embeddings, deploy on free tiers." Result: the PRD was revised (§6.4 own citation verification, §6.9 free-tier budget).

## Where the AI was wrong, and how we caught it
<!-- Add entries as they happen: what it did, how it was caught, the fix. -->
