import { describe, expect, it } from "vitest";
import { numbersIn, quoteAppearsIn, renderAnswer, verifyAnswer, type Passage } from "../src/rag/verify.js";

const passage = (key: string, content: string, page = 1): Passage => ({
  key,
  chunkId: `chunk-${key}`,
  documentId: "doc",
  documentTitle: "Doc",
  versionId: "v1",
  version: 1,
  pageStart: page,
  pageEnd: page,
  content,
});

const contract = passage(
  "P1",
  "12.2 Either party may terminate this Agreement for convenience on ninety (90) days’ written notice. The liability cap is $2,500,000.",
  4,
);
const table = passage(
  "P2",
  "Table 3: Revenue by region (USD thousands)\n| Region | Q1 | Q2 |\n| --- | --- | --- |\n| North America | 1,284.5 | 1,402.0 |\n| EMEA | 902.1 | 955.7 |",
  9,
);

describe("quoteAppearsIn", () => {
  it("matches across typographic quotes, case and whitespace", () => {
    expect(quoteAppearsIn("on ninety (90) days' written   notice", contract.content)).toBe(true);
    expect(quoteAppearsIn("EITHER PARTY MAY TERMINATE", contract.content)).toBe(true);
  });

  it("matches a table row quoted without pipes", () => {
    expect(quoteAppearsIn("North America 1,284.5 1,402.0", table.content)).toBe(true);
    expect(quoteAppearsIn("| North America | 1,284.5 |", table.content)).toBe(true);
  });

  it("accepts elided quotes only when fragments appear in order", () => {
    expect(quoteAppearsIn("Either party may terminate ... written notice", contract.content)).toBe(true);
    expect(quoteAppearsIn("written notice ... Either party may terminate", contract.content)).toBe(false);
  });

  it("rejects text that is not in the source", () => {
    expect(quoteAppearsIn("on thirty (30) days' written notice", contract.content)).toBe(false);
  });
});

describe("numbersIn", () => {
  it("normalises separators and trailing zero decimals", () => {
    expect(numbersIn("$2,500,000 and 1,402.0 and 15%")).toEqual(["2500000", "1402", "15"]);
  });
});

describe("verifyAnswer", () => {
  it("keeps sentences whose quotes are verbatim and assigns shared markers", () => {
    const result = verifyAnswer(
      [
        {
          text: "Either party can terminate for convenience with 90 days' written notice.",
          citations: [{ passage: "P1", quote: "terminate this Agreement for convenience on ninety (90) days’ written notice" }],
        },
        {
          text: "That notice must be written.",
          citations: [{ passage: "p1", quote: "terminate this Agreement for convenience on ninety (90) days' written notice" }],
        },
      ],
      [contract, table],
      "How do I terminate?",
    );
    expect(result.dropped).toEqual([]);
    expect(result.citations).toHaveLength(1);
    expect(result.sentences.map((s) => s.markers)).toEqual([[1], [1]]);
  });

  it("drops sentences with fabricated quotes, unknown passages or no citations", () => {
    const result = verifyAnswer(
      [
        { text: "Notice is 30 days.", citations: [{ passage: "P1", quote: "thirty (30) days written notice" }] },
        { text: "Revenue grew.", citations: [{ passage: "P9", quote: "North America | 1,284.5" }] },
        { text: "This is generally standard.", citations: [] },
      ],
      [contract, table],
      "",
    );
    expect(result.sentences).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual(["quote_not_found", "unknown_passage", "no_citation"]);
  });

  it("drops a sentence whose figure is not in its quote even when the quote is real", () => {
    const result = verifyAnswer(
      [{ text: "North America revenue in Q1 was 1,300.0 thousand.", citations: [{ passage: "P2", quote: "North America | 1,284.5 | 1,402.0" }] }],
      [table],
      "What was North America revenue in Q1?",
    );
    expect(result.dropped[0]?.reason).toBe("ungrounded_number");
  });

  it("allows numbers that come from the question", () => {
    const result = verifyAnswer(
      [{ text: "In Q2, EMEA revenue was 955.7.", citations: [{ passage: "P2", quote: "| EMEA | 902.1 | 955.7 |" }] }],
      [table],
      "What was EMEA revenue in Q2?",
    );
    expect(result.sentences).toHaveLength(1);
  });

  it("rejects trivially short quotes", () => {
    const result = verifyAnswer([{ text: "It may be terminated.", citations: [{ passage: "P1", quote: "may" }] }], [contract], "");
    expect(result.dropped[0]?.reason).toBe("quote_too_short");
  });

  it("strips citation markers the model put inside the sentence text", () => {
    const result = verifyAnswer(
      [{ text: "The liability cap is $2,500,000 [P1].", citations: [{ passage: "P1", quote: "The liability cap is $2,500,000." }] }],
      [contract],
      "",
    );
    expect(result.sentences[0]?.text).toBe("The liability cap is $2,500,000.");
  });
});

describe("renderAnswer", () => {
  it("renders paragraphs and bullets with markers", () => {
    const md = renderAnswer([
      { text: "Two regions are listed.", bullet: false, markers: [1] },
      { text: "North America", bullet: true, markers: [1] },
      { text: "EMEA", bullet: true, markers: [2] },
    ]);
    expect(md).toBe("Two regions are listed. [1]\n- North America [1]\n- EMEA [2]");
  });
});
