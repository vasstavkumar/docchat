import { CATEGORIES, type Category } from "./golden.js";
import type { CaseResult } from "./score.js";

export type ProbeCheck = { name: string; passed: boolean; detail?: string };
export type ProbeResult = { name: string; status: "pass" | "fail" | "skipped"; checks: ProbeCheck[]; note?: string };

export type Ratio = { hits: number; total: number; value: number | null };

type Spread = { n: number; min: number | null; median: number | null; max: number | null };

export type Calibration = {
  answerable: Spread;
  abstain: Spread;
  recommended: { threshold: number; f1: number; youdenJ: number } | null;
};

export type RetrievalSummary = {
  recallAt8: Ratio;
  mrr: number | null;
  gateAnswerablePassed: Ratio;
  gateAbstainRejected: Ratio;
  calibration: Calibration;
};

export type Summary = {
  categories: { category: Category; passed: number; scored: number; unavailable: number }[];
  answerAccuracy: Ratio;
  correctAbstention: Ratio;
  abstentionPrecision: Ratio;
  abstentionRecall: Ratio;
  citationValidity: Ratio;
  citationPageAccuracy: Ratio;
  retrieval: RetrievalSummary;
  abstentionCauses: Record<"correct" | "wrong", Record<string, number>>;
  verifierDrops: { sentences: number; reasons: Record<string, number> };
  latencyMs: { p50: number | null; p95: number | null };
  aiUnavailable: number;
  retries: number;
  models: Record<string, number>;
};

export type Target = { name: string; target: string; actual: string; met: boolean };

export const RECALL_K = 8;

function ratio(hits: number, total: number): Ratio {
  return { hits, total, value: total ? hits / total : null };
}

function count<T>(items: T[], predicate: (item: T) => boolean): number {
  return items.filter(predicate).length;
}

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

function tally(keys: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of keys) out[key] = (out[key] ?? 0) + 1;
  return out;
}

function spread(values: number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, min: sorted[0] ?? null, median: percentile(sorted, 50), max: sorted.at(-1) ?? null };
}

type SimilarityPoint = { similarity: number; abstain: boolean };

function calibrate(points: SimilarityPoint[]): Calibration {
  const answerable = spread(points.filter((p) => !p.abstain).map((p) => p.similarity));
  const abstain = spread(points.filter((p) => p.abstain).map((p) => p.similarity));
  const sims = [...new Set(points.map((p) => p.similarity))].sort((a, b) => a - b);
  if (!answerable.n || !abstain.n) return { answerable, abstain, recommended: null };

  let best: Calibration["recommended"] = null;
  for (let i = 1; i < sims.length; i++) {
    const threshold = ((sims[i - 1] ?? 0) + (sims[i] ?? 0)) / 2;
    const tp = count(points, (p) => p.abstain && p.similarity < threshold);
    const fp = count(points, (p) => !p.abstain && p.similarity < threshold);
    const f1 = (2 * tp) / (2 * tp + fp + (abstain.n - tp));
    const youdenJ = tp / abstain.n - fp / answerable.n;
    if (!best || f1 > best.f1 || (f1 === best.f1 && youdenJ > best.youdenJ)) {
      best = { threshold: Math.round(threshold * 1000) / 1000, f1, youdenJ };
    }
  }
  return { answerable, abstain, recommended: best };
}

type RetrievalItem = Pick<CaseResult, "expect" | "retrieval" | "diagnostics">;

export function summarizeRetrieval(items: RetrievalItem[]): RetrievalSummary {
  const answerable = items.filter((r) => r.expect === "answer" && r.retrieval);
  const abstain = items.filter((r) => r.expect === "abstain" && r.retrieval);
  const points = items.flatMap((r) => {
    const similarity = r.retrieval?.topSimilarity ?? r.diagnostics?.topSimilarity ?? null;
    return similarity === null ? [] : [{ similarity, abstain: r.expect === "abstain" }];
  });
  return {
    recallAt8: ratio(count(answerable, (r) => (r.retrieval?.rank ?? Infinity) <= RECALL_K), answerable.length),
    mrr: answerable.length
      ? answerable.reduce((sum, r) => sum + (r.retrieval?.rank ? 1 / r.retrieval.rank : 0), 0) / answerable.length
      : null,
    gateAnswerablePassed: ratio(count(answerable, (r) => r.retrieval?.passed === true), answerable.length),
    gateAbstainRejected: ratio(count(abstain, (r) => r.retrieval?.passed === false), abstain.length),
    calibration: calibrate(points),
  };
}

export function summarize(results: CaseResult[], retries: number): Summary {
  const scored = results.filter((r) => r.outcome !== "ai_unavailable");
  const answerable = scored.filter((r) => r.expect === "answer");
  const abstainCases = scored.filter((r) => r.expect === "abstain");
  const predictedAbstain = scored.filter((r) => r.status === "not_found");
  const truePositives = count(predictedAbstain, (r) => r.expect === "abstain");
  const withPages = scored.filter((r) => r.citations.onExpectedPage !== null);
  const latencies = scored.flatMap((r) => (r.latencyMs === null ? [] : [r.latencyMs]));
  const cause = (r: CaseResult) => r.diagnostics?.reason ?? "unknown";

  return {
    categories: CATEGORIES.map((category) => {
      const inCategory = results.filter((r) => r.category === category);
      return {
        category,
        passed: count(inCategory, (r) => r.outcome === "pass"),
        scored: count(inCategory, (r) => r.outcome !== "ai_unavailable"),
        unavailable: count(inCategory, (r) => r.outcome === "ai_unavailable"),
      };
    }).filter((c) => c.scored + c.unavailable > 0),
    answerAccuracy: ratio(count(answerable, (r) => r.outcome === "pass"), answerable.length),
    correctAbstention: ratio(count(abstainCases, (r) => r.outcome === "pass"), abstainCases.length),
    abstentionPrecision: ratio(truePositives, predictedAbstain.length),
    abstentionRecall: ratio(truePositives, abstainCases.length),
    citationValidity: ratio(
      scored.reduce((n, r) => n + r.citations.valid, 0),
      scored.reduce((n, r) => n + r.citations.total, 0),
    ),
    citationPageAccuracy: ratio(count(withPages, (r) => r.citations.onExpectedPage === true), withPages.length),
    retrieval: summarizeRetrieval(results),
    abstentionCauses: {
      correct: tally(predictedAbstain.filter((r) => r.expect === "abstain").map(cause)),
      wrong: tally(predictedAbstain.filter((r) => r.expect === "answer").map(cause)),
    },
    verifierDrops: {
      sentences: scored.reduce((n, r) => n + (r.diagnostics?.droppedSentences ?? 0), 0),
      reasons: tally(scored.flatMap((r) => r.diagnostics?.dropReasons ?? [])),
    },
    latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95) },
    aiUnavailable: count(results, (r) => r.outcome === "ai_unavailable"),
    retries,
    models: tally(scored.flatMap((r) => (r.model ? [r.model] : []))),
  };
}

export const pct = (r: Ratio) => (r.value === null ? "n/a" : `${(r.value * 100).toFixed(1)}%`);

export function evaluateTargets(summary: Summary, probes: ProbeResult[]): Target[] {
  const atLeast = (name: string, r: Ratio, min: number): Target => ({
    name,
    target: `>= ${min * 100}%`,
    actual: `${pct(r)} (${r.hits}/${r.total})`,
    met: r.value === null || r.value >= min,
  });
  return [
    atLeast("Answerable questions correct", summary.answerAccuracy, 0.9),
    atLeast("Unanswerable questions abstained", summary.correctAbstention, 0.95),
    atLeast("Citations valid", summary.citationValidity, 1),
    ...probes.map((p) => ({ name: `Probe: ${p.name}`, target: "pass", actual: p.status, met: p.status !== "fail" })),
  ];
}
