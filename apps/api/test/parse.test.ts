import { describe, expect, it } from "vitest";
import {
  detectMime,
  parseDocument,
  TooManyPagesError,
  UnreadableDocumentError,
  UnsupportedFileError,
} from "../src/ingest/parse.js";
import { buildDocx, buildPdf, prose } from "./fixtures/build.js";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function reportPdf() {
  return buildPdf([
    {
      items: [
        { x: 72, top: 72, text: "Annual Report", size: 22 },
        { x: 72, top: 120, text: "1 Introduction", size: 14 },
        ...prose(150, [
          "This report describes the results of the company for the financial year.",
          "It covers revenue, costs and the outlook for the coming year.",
        ]),
        ...prose(200, ["The second paragraph starts after a clear vertical gap and stands alone."]),
      ],
    },
    {
      items: [
        { x: 72, top: 72, text: "2 Results", size: 14 },
        ...prose(100, ["Revenue rose by eight percent while operating costs stayed flat across all regions."]),
        { x: 300, top: 740, text: "2", size: 9 },
      ],
    },
    { items: [] },
  ]);
}

describe("parseDocument (pdf)", () => {
  it("rebuilds headings and paragraphs page by page", async () => {
    const progress: [number, number][] = [];
    const doc = await parseDocument(await reportPdf(), "application/pdf", { onProgress: (d, t) => progress.push([d, t]) });

    expect(doc.title).toBe("Annual Report");
    expect(doc.pages.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(doc.pages[0]!.text.split("\n\n")).toEqual([
      "# Annual Report",
      "## 1 Introduction",
      "This report describes the results of the company for the financial year. It covers revenue, costs and the outlook for the coming year.",
      "The second paragraph starts after a clear vertical gap and stands alone.",
    ]);
    expect(doc.pages[1]!.text).toBe("## 2 Results\n\nRevenue rose by eight percent while operating costs stayed flat across all regions.");
    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it("marks pages without a text layer", async () => {
    const doc = await parseDocument(await reportPdf(), "application/pdf");
    expect(doc.pages[2]).toEqual({ number: 3, text: "", hasTextLayer: false, tableCount: 0 });
    expect(doc.pages[0]!.hasTextLayer).toBe(true);
  });

  it("rejects documents over the page limit", async () => {
    await expect(parseDocument(await reportPdf(), "application/pdf", { maxPages: 2 })).rejects.toBeInstanceOf(TooManyPagesError);
  });

  it("reports damaged PDFs as unreadable", async () => {
    const pdf = await reportPdf();
    await expect(parseDocument(Buffer.concat([pdf.subarray(0, 40), Buffer.alloc(200, 7)]), "application/pdf")).rejects.toBeInstanceOf(
      UnreadableDocumentError,
    );
  });

  it("reads a two-column page column by column", async () => {
    const left = Array.from({ length: 8 }, (_, i) => `Left column sentence number ${i + 1} continues here.`);
    const right = Array.from({ length: 8 }, (_, i) => `Right column sentence number ${i + 1} continues on.`);
    const doc = await parseDocument(
      await buildPdf([{ items: [...prose(100, left, 10, 50), ...prose(100, right, 10, 320)] }]),
      "application/pdf",
    );
    const text = doc.pages[0]!.text;
    expect(text.indexOf("Left column sentence number 8")).toBeLessThan(text.indexOf("Right column sentence number 1"));
  });
});

describe("parseDocument (docx, text)", () => {
  it("converts a Word document's headings and tables to markdown", async () => {
    const docx = buildDocx([
      { heading: 1, text: "Lease Agreement" },
      { heading: 2, text: "4.2 Termination" },
      { text: "Either party may terminate with 90 days notice." },
      { table: [["Item", "Amount"], ["Deposit", "$1,500.00"], ["Rent", "$2,250 & fees"]] },
    ]);
    expect(await detectMime(docx, "lease.docx")).toBe(DOCX);
    const doc = await parseDocument(docx, DOCX);
    expect(doc.title).toBe("Lease Agreement");
    expect(doc.pages).toHaveLength(1);
    expect(doc.pages[0]!.tableCount).toBe(1);
    expect(doc.pages[0]!.text).toBe(
      [
        "# Lease Agreement",
        "## 4.2 Termination",
        "Either party may terminate with 90 days notice.",
        "| Item | Amount |\n| --- | --- |\n| Deposit | $1,500.00 |\n| Rent | $2,250 & fees |",
      ].join("\n\n"),
    );
  });

  it("splits long text into numbered pseudo-pages at paragraph boundaries", async () => {
    const paragraph = "Plain text paragraph about the contract terms and obligations. ".repeat(10).trim();
    const text = Array.from({ length: 20 }, () => paragraph).join("\n\n");
    const doc = await parseDocument(Buffer.from(text), "text/plain");
    expect(doc.pages.length).toBeGreaterThan(3);
    expect(doc.pages.map((p) => p.number)).toEqual(doc.pages.map((_, i) => i + 1));
    for (const page of doc.pages) {
      expect(page.text.length).toBeLessThanOrEqual(3000);
      expect(page.text.split("\n\n").every((p) => p === paragraph)).toBe(true);
    }
  });

  it("keeps markdown structure as is", async () => {
    const doc = await parseDocument(Buffer.from("# Notes\n\nSome text.\n\n## Detail\n\nMore text."), "text/markdown");
    expect(doc.title).toBe("Notes");
    expect(doc.pages[0]!.text).toBe("# Notes\n\nSome text.\n\n## Detail\n\nMore text.");
  });
});

describe("detectMime", () => {
  it("accepts PDFs by content and text files by extension", async () => {
    expect(await detectMime(await reportPdf(), "report.pdf")).toBe("application/pdf");
    expect(await detectMime(Buffer.from("# Title\n\nHello"), "notes.md")).toBe("text/markdown");
    expect(await detectMime(Buffer.from("héllo wörld"), "notes.txt")).toBe("text/plain");
  });

  it("rejects an executable renamed to .pdf", async () => {
    const exe = Buffer.concat([Buffer.from("MZ\x90\x00\x03\x00\x00\x00", "latin1"), Buffer.alloc(120), Buffer.from("PE\0\0", "latin1"), Buffer.alloc(200)]);
    exe.writeUInt32LE(128, 0x3c);
    await expect(detectMime(exe, "invoice.pdf")).rejects.toBeInstanceOf(UnsupportedFileError);
  });

  it("rejects binary content in a .txt and unknown bytes in a .pdf", async () => {
    const binary = Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x10, 0x80, 0x00, 0x41]);
    await expect(detectMime(binary, "notes.txt")).rejects.toBeInstanceOf(UnsupportedFileError);
    await expect(detectMime(Buffer.from([0xc3, 0x28, 0x41]), "notes.txt")).rejects.toBeInstanceOf(UnsupportedFileError);
    await expect(detectMime(Buffer.from("just text"), "report.pdf")).rejects.toBeInstanceOf(UnsupportedFileError);
    await expect(detectMime(Buffer.alloc(0), "empty.txt")).rejects.toThrow("empty");
  });
});
