import { beforeEach, describe, expect, it, vi } from "vitest";

const passage = {
  key: "P1",
  chunkId: "chunk-1",
  documentId: "doc-1",
  documentTitle: "Annual Report",
  versionId: "v1",
  version: 1,
  pageStart: 5,
  pageEnd: 5,
  content: "| Region | Q4 2025 |\n| --- | --- |\n| Total | 129,843 |",
  vectorScore: 0.74,
  textRank: 0.2,
  fused: 0.03,
};

const drafts: unknown[] = [];
const generateJson = vi.fn(async (_req: unknown, parse: (v: unknown) => unknown) => ({
  text: "",
  model: "test-model",
  value: parse(drafts.shift()),
}));
let passed = true;

vi.mock("../src/ai/gemini.js", () => ({
  AiUnavailableError: class extends Error {},
  embedQuery: async () => [1],
  generateJson: (req: unknown, parse: (v: unknown) => unknown) => generateJson(req, parse),
}));
vi.mock("../src/db.js", () => ({ withUser: (_id: string, fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("../src/rag/retrieve.js", () => ({
  retrieve: async () => ({ passages: [passage], passed, topSimilarity: passed ? 0.74 : 0.41 }),
}));

const { answerQuestion } = await import("../src/rag/answer.js");
const ask = (question = "What was total revenue in Q4 2025?") =>
  answerQuestion({ userId: "u", question, documentIds: null, history: [] });

beforeEach(() => {
  drafts.length = 0;
  generateJson.mockClear();
  passed = true;
});

describe("answerQuestion", () => {
  it("abstains at the gate without calling the model", async () => {
    passed = false;
    const outcome = await ask("Who is the CEO of a different company?");
    expect(outcome.status).toBe("not_found");
    expect(outcome.diagnostics.reason).toBe("gate");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("returns the model's not_found as an abstention", async () => {
    drafts.push({ status: "not_found", sentences: [] });
    const outcome = await ask();
    expect(outcome.diagnostics.reason).toBe("model");
  });

  it("repairs once when every sentence fails verification, then keeps the verified answer", async () => {
    drafts.push({
      status: "answered",
      sentences: [{ text: "Total Q4 2025 revenue was $129.8 million.", citations: [{ passage: "P1", quote: "| Total | 129,843 |" }] }],
    });
    drafts.push({
      status: "answered",
      sentences: [{ text: "Total Q4 2025 revenue was 129,843 thousand.", citations: [{ passage: "P1", quote: "| Total | 129,843 |" }] }],
    });
    const outcome = await ask();
    expect(generateJson).toHaveBeenCalledTimes(2);
    const retryPrompt = (generateJson.mock.calls[1]![0] as { user: string }).user;
    expect(retryPrompt).toContain("copied exactly");
    expect(outcome.status).toBe("answered");
    expect(outcome.diagnostics.repaired).toBe(true);
    if (outcome.status === "answered") expect(outcome.content).toBe("Total Q4 2025 revenue was 129,843 thousand. [1]");
  });

  it("abstains when the repair also fails verification", async () => {
    const bad = {
      status: "answered",
      sentences: [{ text: "Revenue was $130 million.", citations: [{ passage: "P1", quote: "| Total | 129,843 |" }] }],
    };
    drafts.push(bad, bad);
    const outcome = await ask();
    expect(outcome.status).toBe("not_found");
    expect(outcome.diagnostics.reason).toBe("verification");
    expect(outcome.diagnostics.dropReasons).toEqual(["ungrounded_number"]);
  });
});
