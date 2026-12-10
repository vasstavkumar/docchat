import { randomUUID } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { deleteAccount, PageCache, signUp, upload } from "./lib/api.js";
import { retrievalFor, runCase, type Context } from "./lib/cases.js";
import { CATEGORIES, loadGolden, type Category, type GoldenCase } from "./lib/golden.js";
import { ApiClient } from "./lib/http.js";
import { waitForDocuments } from "./lib/ingest.js";
import { evaluateTargets, summarize, summarizeRetrieval, type ProbeResult } from "./lib/metrics.js";
import { deleteProbe, FIXTURE, injectionProbe, isolationProbe, versionPhase } from "./lib/probes.js";
import { renderCalibration, renderMarkdown, type RunInfo } from "./lib/report.js";
import { DocMap, type CaseResult } from "./lib/score.js";

const evalDir = fileURLToPath(new URL(".", import.meta.url));
const fixturesDir = join(evalDir, "fixtures");
const resultsDir = join(evalDir, "results");

const { values: flags } = parseArgs({
  options: {
    only: { type: "string" },
    limit: { type: "string" },
    keep: { type: "boolean", default: false },
    "no-fail": { type: "boolean", default: false },
    "skip-probes": { type: "boolean", default: false },
    calibrate: { type: "boolean", default: false },
  },
});

const config = {
  baseUrl: (process.env.BASE_URL ?? "http://localhost:4000").replace(/\/$/, ""),
  delayMs: Number(process.env.EVAL_DELAY_MS ?? 1500),
  maxRetries: Number(process.env.EVAL_MAX_RETRIES ?? 5),
  ingestTimeoutMs: Number(process.env.EVAL_INGEST_TIMEOUT_MS ?? 15 * 60_000),
  currentThreshold: Number(process.env.RETRIEVAL_MIN_SIMILARITY ?? 0.55),
};

function selectCases(golden: GoldenCase[]): GoldenCase[] {
  const only = flags.only;
  if (only !== undefined && !CATEGORIES.includes(only as Category)) {
    throw new Error(`--only must be one of ${CATEGORIES.join(", ")}`);
  }
  const filtered = only ? golden.filter((c) => c.category === only) : golden;
  return flags.limit ? filtered.slice(0, Number(flags.limit)) : filtered;
}

async function assertApiUp() {
  const response = await fetch(`${config.baseUrl}/api/health`).catch(() => null);
  if (!response?.ok) throw new Error(`API not reachable at ${config.baseUrl}/api/health`);
}

async function uploadFixtures(owner: ApiClient, docs: DocMap): Promise<string[]> {
  const files = (await readdir(fixturesDir)).filter((f) => f !== FIXTURE.policyV2 && !f.startsWith(".")).sort();
  if (!files.includes(FIXTURE.contract)) throw new Error("fixtures missing: run `npm run fixtures --workspace apps/api`");
  console.log(`Uploading ${files.length} fixtures as user A`);
  for (const file of files) docs.set(file, (await upload(owner, fixturesDir, file)).id);
  const { failed } = await waitForDocuments(owner, docs.allIds(), config.ingestTimeoutMs);
  return failed;
}

async function writeOutputs(name: string, json: unknown, markdown: string, publish: boolean) {
  await mkdir(resultsDir, { recursive: true });
  await writeFile(join(resultsDir, `${name}.json`), `${JSON.stringify(json, null, 2)}\n`);
  await writeFile(join(resultsDir, `${name}.md`), markdown);
  if (publish) await writeFile(join(evalDir, "REPORT.md"), markdown);
  console.log(`\nWrote eval/results/${name}.json and .md${publish ? " and eval/REPORT.md" : ""}`);
}

async function calibrateOnly(ctx: Context, cases: GoldenCase[], run: RunInfo) {
  const items = [];
  for (const c of cases.filter((c) => c.category !== "version" && c.history.length === 0)) {
    const retrieval = await retrievalFor(ctx, c);
    if (!ctx.retrievalEnabled) throw new Error("--calibrate needs EVAL_ENDPOINTS=true on the API");
    console.log(`  ${c.id.padEnd(34)} top=${retrieval?.topSimilarity?.toFixed(3) ?? "n/a"} rank=${retrieval?.rank ?? "-"}`);
    items.push({ id: c.id, expect: c.expect, retrieval, diagnostics: null });
  }
  const retrieval = summarizeRetrieval(items);
  const markdown = renderCalibration({ ...run, cases: items.length }, retrieval);
  console.log(`\n${markdown}`);
  await writeOutputs("calibration", { run, retrieval, items }, markdown, false);
}

async function evaluate(ctx: Context, cases: GoldenCase[], intruder: ApiClient, runProbes: boolean) {
  const results: CaseResult[] = [];
  const probes: ProbeResult[] = [];
  console.log(`\nAnswering ${cases.length} cases`);
  for (const c of cases.filter((c) => c.category !== "version")) results.push(await runCase(ctx, c));

  const versionCases = cases.filter((c) => c.category === "version");
  if (versionCases.length || runProbes) {
    const phase = await versionPhase(ctx, fixturesDir, versionCases, config.ingestTimeoutMs, runProbes);
    results.push(...phase.results);
    if (runProbes) probes.push(phase.probe);
  }
  if (runProbes) {
    probes.push(await isolationProbe(ctx, intruder, fixturesDir));
    probes.push(await deleteProbe(ctx));
    probes.push(await injectionProbe(ctx, results.filter((r) => r.category === "injection")));
  }
  return { results, probes };
}

async function main() {
  const golden = await loadGolden(join(evalDir, "golden.json"));
  const cases = selectCases(golden);
  const partial = Boolean(flags.only || flags.limit || flags["skip-probes"]);
  const run: RunInfo = {
    startedAt: new Date().toISOString(),
    baseUrl: config.baseUrl,
    mode: flags.calibrate ? "calibrate" : partial ? "partial" : "full",
    cases: cases.length,
    currentThreshold: config.currentThreshold,
  };
  await assertApiUp();

  let retries = 0;
  const policy = {
    maxRetries: config.maxRetries,
    onRetry: (reason: string, waitMs: number) => {
      retries++;
      console.log(`  ${reason}, retrying in ${(waitMs / 1000).toFixed(0)}s`);
    },
  };
  const owner = new ApiClient(config.baseUrl, policy);
  const intruder = new ApiClient(config.baseUrl, policy);
  const password = `eval-${randomUUID()}`;
  const tag = randomUUID().slice(0, 8);
  const emails = [`eval-a-${tag}@example.com`, `eval-b-${tag}@example.com`] as const;
  await signUp(owner, emails[0], password);
  await signUp(intruder, emails[1], password);
  console.log(`Signed up ${emails[0]} (A) and ${emails[1]} (B)`);

  try {
    const docs = new DocMap();
    const failedIngestion = await uploadFixtures(owner, docs);
    const ctx: Context = {
      owner,
      docs,
      pages: new PageCache(owner),
      delayMs: config.delayMs,
      retrievalEnabled: true,
      answers: [],
      conversations: [],
    };
    if (flags.calibrate) return await calibrateOnly(ctx, cases, run);

    const { results, probes } = await evaluate(ctx, cases, intruder, !flags["skip-probes"]);
    const summary = summarize(results, retries);
    const targets = evaluateTargets(summary, probes);
    const markdown = renderMarkdown(run, summary, targets, probes, results);
    console.log(`\n${markdown}`);
    await writeOutputs("latest", { run, failedIngestion, summary, targets, probes, results }, markdown, run.mode === "full");

    const missed = targets.filter((t) => !t.met);
    if (missed.length) {
      console.log(`\nMissed: ${missed.map((t) => t.name).join("; ")}`);
      if (!flags["no-fail"]) process.exitCode = 1;
    }
  } finally {
    if (flags.keep) {
      console.log(`\nKept users ${emails.join(", ")} with password ${password}`);
    } else {
      for (const client of [owner, intruder]) {
        await deleteAccount(client, password).catch((error: Error) => console.warn(`  cleanup: ${error.message}`));
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
