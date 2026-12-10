import { describe, expect, it } from "vitest";
import { chunkDocument, estimateTokens } from "../src/ingest/chunk.js";
import { parseDocument } from "../src/ingest/parse.js";
import type { ParsedDocument } from "../src/ingest/types.js";
import { buildPdf, prose, row, type Placed } from "./fixtures/build.js";

const page = (number: number, text: string) => ({ number, text, hasTextLayer: true, tableCount: 0 });
const sentence = (n: number) => `Sentence ${n} explains one more detail of the agreement between the parties.`;
const sentences = (from: number, count: number) => Array.from({ length: count }, (_, i) => sentence(from + i)).join(" ");

const HEADER = "| Month | Region | Units | Revenue |";

function tableRows(from: number, count: number, top: number): Placed[] {
  return Array.from({ length: count }, (_, i) => {
    const n = from + i;
    return row(top + i * 14, [
      { x: 72, text: `M-${n}` },
      { x: 160, text: n % 2 ? "North" : "South" },
      { x: 330, text: String(n * 7), align: "right" },
      { x: 460, text: `${(n * 1234.5).toFixed(1)}`, align: "right" },
    ]);
  }).flat();
}

const headerRow = (top: number) =>
  row(top, [
    { x: 72, text: "Month" },
    { x: 160, text: "Region" },
    { x: 330, text: "Units", align: "right" },
    { x: 460, text: "Revenue", align: "right" },
  ]);

describe("chunkDocument", () => {
  it("tracks the heading path and never exceeds the size limits", () => {
    const doc: ParsedDocument = {
      title: null,
      pages: [
        page(1, `# Section 4\n\nIntro to section four.\n\n## 4.2 Termination\n\n${sentences(1, 40)}`),
        page(2, `## 4.3 Notices\n\n${sentences(41, 5)}\n\n# Section 5\n\n${sentences(46, 3)}`),
      ],
    };
    const chunks = chunkDocument(doc, { targetTokens: 200, maxTokens: 300, overlapTokens: 30 });

    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i));
    expect(chunks.every((c) => c.content.trim().length > 0 && estimateTokens(c.content) <= 300)).toBe(true);
    expect(chunks[0]!.heading).toBe("Section 4");
    expect(chunks.find((c) => c.content.includes(sentence(20)))!.heading).toBe("Section 4 › 4.2 Termination");
    expect(chunks.find((c) => c.content.includes(sentence(42)))!.heading).toBe("Section 4 › 4.3 Notices");
    expect(chunks.at(-1)!.heading).toBe("Section 5");
    expect(chunks.at(-1)!.content).toContain(sentence(48));
  });

  it("carries a sentence of overlap into the next prose chunk", () => {
    const doc: ParsedDocument = { title: null, pages: [page(1, sentences(1, 60))] };
    const chunks = chunkDocument(doc, { targetTokens: 200, maxTokens: 300, overlapTokens: 30 });
    expect(chunks.length).toBeGreaterThan(2);
    for (let i = 1; i < chunks.length; i++) {
      const lastOfPrevious = chunks[i - 1]!.content.split(/(?<=\.)\s+/).at(-1)!;
      expect(chunks[i]!.content.startsWith(lastOfPrevious)).toBe(true);
    }
  });

  it("records page ranges for chunks that cross a page boundary", async () => {
    const lines = (from: number) => Array.from({ length: 6 }, (_, i) => sentence(from + i));
    const pdf = await buildPdf([{ items: prose(600, lines(1)) }, { items: prose(72, lines(7)) }, { items: prose(72, lines(13)) }]);
    const doc = await parseDocument(pdf, "application/pdf");
    const chunks = chunkDocument(doc, { targetTokens: 150, maxTokens: 250, overlapTokens: 20 });

    const crossing = chunks.find((c) => c.content.includes(sentence(6)) && c.content.includes(sentence(7)));
    expect(crossing).toMatchObject({ pageStart: 1, pageEnd: 2 });
    expect(chunks[0]!.pageStart).toBe(1);
    expect(chunks.at(-1)!.pageEnd).toBe(3);
    for (const chunk of chunks) {
      const numbers = [...chunk.content.matchAll(/Sentence (\d+)/g)].map((m) => Number(m[1]));
      expect(chunk.pageStart).toBe(Math.ceil(Math.min(...numbers) / 6));
      expect(chunk.pageEnd).toBe(Math.ceil(Math.max(...numbers) / 6));
    }
  });

  it("puts a small table in its own chunk with its caption", () => {
    const table = "| Region | Q1 |\n| --- | --- |\n| North | 1,284.5 |\n| South | 998.7 |";
    const doc: ParsedDocument = {
      title: null,
      pages: [page(1, `${sentences(1, 3)}\n\nTable 3: Revenue by region (USD thousands)\n\n${table}\n\n${sentences(4, 2)}`)],
    };
    const chunks = chunkDocument(doc);
    expect(chunks.map((c) => c.kind)).toEqual(["text", "table", "text"]);
    expect(chunks[1]!.content).toBe(`Table 3: Revenue by region (USD thousands)\n\n${table}`);
    expect(chunks[0]!.content).not.toContain("Table 3");
  });

  it("splits a long table across pages by rows and repeats the header in every chunk", async () => {
    const pdf = await buildPdf([
      {
        items: [
          { x: 72, top: 60, text: "Monthly sales", size: 16 },
          { x: 72, top: 90, text: "Table 7: Units and revenue by month (USD)", size: 10 },
          ...headerRow(110),
          ...tableRows(1, 45, 126),
        ],
      },
      { items: [...headerRow(72), ...tableRows(46, 45, 88)] },
      { items: [...tableRows(91, 30, 72), ...prose(600, ["All revenue figures are stated before tax and returns."])] },
    ]);
    const doc = await parseDocument(pdf, "application/pdf");
    expect(doc.pages.map((p) => p.tableCount)).toEqual([1, 1, 1]);
    expect(doc.pages[2]!.text.startsWith(`${HEADER}\n| --- | --- | --- | --- |\n| M-91 |`)).toBe(true);

    const chunks = chunkDocument(doc, { targetTokens: 300, maxTokens: 500 });
    const tables = chunks.filter((c) => c.kind === "table");
    expect(tables.length).toBeGreaterThan(3);
    for (const chunk of tables) {
      const [caption, ...table] = chunk.content.split("\n");
      expect(caption).toBe("Table 7: Units and revenue by month (USD)");
      expect(table.slice(1, 3)).toEqual([HEADER, "| --- | --- | --- | --- |"]);
      expect(chunk.heading).toBe("Monthly sales");
      expect(estimateTokens(chunk.content)).toBeLessThanOrEqual(500);
    }
    const rows = tables.flatMap((c) => c.content.split("\n").filter((l) => /^\| M-/.test(l)));
    expect(rows).toHaveLength(120);
    expect(rows[44]).toBe(`| M-45 | North | 315 | ${(45 * 1234.5).toFixed(1)} |`);
    expect(rows.map((r) => r.split(" | ")[0])).toEqual(Array.from({ length: 120 }, (_, i) => `| M-${i + 1}`));

    const pagesOf = (n: number) => tables.find((c) => c.content.includes(`| M-${n} |`))!;
    expect(pagesOf(1).pageStart).toBe(1);
    expect(pagesOf(120).pageEnd).toBe(3);
    expect(tables.some((c) => c.pageStart === 1 && c.pageEnd === 2)).toBe(true);
    expect(chunks.at(-1)).toMatchObject({ kind: "text", pageStart: 3, pageEnd: 3 });
  });

  it("drops whitespace-only content", () => {
    const doc: ParsedDocument = { title: null, pages: [page(1, "   \n\n  "), { number: 2, text: "", hasTextLayer: false, tableCount: 0 }] };
    expect(chunkDocument(doc)).toEqual([]);
  });
});
