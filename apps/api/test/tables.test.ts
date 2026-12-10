import { describe, expect, it } from "vitest";
import { parseDocument } from "../src/ingest/parse.js";
import { findTables, type TextLine } from "../src/ingest/tables.js";
import { buildPdf, prose, row, type Placed } from "./fixtures/build.js";

const RIGHT = [220, 300, 380, 460];

function quarterRow(top: number, label: string, values: string[], labelX = 72): Placed[] {
  return row(top, [{ x: labelX, text: label }, ...values.map((text, i) => ({ x: RIGHT[i]!, text, align: "right" as const }))]);
}

async function pageText(items: Placed[], rotate?: 90) {
  const doc = await parseDocument(await buildPdf([{ items, rotate }]), "application/pdf");
  return doc.pages[0]!;
}

function tableLines(text: string): string[] {
  return text.split("\n").filter((l) => l.startsWith("|"));
}

describe("table detection", () => {
  it("rebuilds a borderless quarterly revenue table with exact values per column", async () => {
    const page = await pageText([
      ...prose(80, ["Revenue grew in every region during the year, led by strong demand in Asia."]),
      { x: 72, top: 150, text: "Table 3: Revenue by region (USD thousands)", size: 10 },
      ...quarterRow(175, "Region", ["Q1", "Q2", "Q3", "Q4"]),
      ...quarterRow(191, "North America", ["1,284.5", "1,302.0", "998.7", "12,410.25"]),
      ...quarterRow(207, "Europe", ["842.1", "77.0", "1,005.3", "915.8"]),
      ...quarterRow(223, "Asia Pacific", ["3,410.9", "3,512.4", "3,677.0", "4,001.6"]),
      ...prose(270, ["Figures are unaudited and may be restated in the annual report."]),
    ]);

    expect(page.tableCount).toBe(1);
    expect(tableLines(page.text)).toEqual([
      "| Region | Q1 | Q2 | Q3 | Q4 |",
      "| --- | --- | --- | --- | --- |",
      "| North America | 1,284.5 | 1,302.0 | 998.7 | 12,410.25 |",
      "| Europe | 842.1 | 77.0 | 1,005.3 | 915.8 |",
      "| Asia Pacific | 3,410.9 | 3,512.4 | 3,677.0 | 4,001.6 |",
    ]);
    const blocks = page.text.split("\n\n");
    const tableIndex = blocks.findIndex((b) => b.startsWith("| Region"));
    expect(blocks[tableIndex - 1]).toBe("Table 3: Revenue by region (USD thousands)");
    expect(blocks.at(-1)).toBe("Figures are unaudited and may be restated in the annual report.");
  });

  it("keeps empty cells in place and footnote markers, units and dashes verbatim", async () => {
    const page = await pageText([
      ...quarterRow(100, "Segment", ["2022", "2023", "Change", "Margin"]),
      ...quarterRow(116, "Services", ["1,284.5*", "", "(12.3)", "14 %"]),
      ...quarterRow(132, "Hardware", ["—", "n/a", "+4.1", "9.8%"]),
      ...row(148, [
        { x: 72, text: "Licensing" },
        { x: 150, text: "$" },
        { x: 220, text: "310.0", align: "right" },
        { x: 300, text: "295.5†", align: "right" },
        { x: 380, text: "", align: "right" },
        { x: 460, text: "41.0%", align: "right" },
      ]),
    ]);
    expect(tableLines(page.text)).toEqual([
      "| Segment | 2022 | 2023 | Change | Margin |",
      "| --- | --- | --- | --- | --- |",
      "| Services | 1,284.5* |  | (12.3) | 14 % |",
      "| Hardware | — | n/a | +4.1 | 9.8% |",
      "| Licensing | $ 310.0 | 295.5† |  | 41.0% |",
    ]);
  });

  it("merges a wrapped cell into its row and keeps indented sub-rows", async () => {
    const page = await pageText([
      ...quarterRow(100, "Line item", ["Q1", "Q2", "Q3", "Q4"]),
      ...quarterRow(118, "Revenue", ["100.0", "110.0", "120.0", "130.0"]),
      ...quarterRow(136, "of which: services", ["40.0", "41.5", "43.0", "44.2"], 84),
      ...row(154, [
        { x: 72, text: "Other operating" },
        { x: 220, text: "5.0", align: "right" },
        { x: 300, text: "6.0", align: "right" },
        { x: 380, text: "7.0", align: "right" },
        { x: 460, text: "8.0", align: "right" },
      ]),
      ...row(166, [{ x: 72, text: "income" }]),
      ...quarterRow(184, "Total", ["105.0", "116.0", "127.0", "138.0"]),
    ]);
    expect(tableLines(page.text)).toEqual([
      "| Line item | Q1 | Q2 | Q3 | Q4 |",
      "| --- | --- | --- | --- | --- |",
      "| Revenue | 100.0 | 110.0 | 120.0 | 130.0 |",
      "| of which: services | 40.0 | 41.5 | 43.0 | 44.2 |",
      "| Other operating income | 5.0 | 6.0 | 7.0 | 8.0 |",
      "| Total | 105.0 | 116.0 | 127.0 | 138.0 |",
    ]);
  });

  it("merges a continuation line that fills only some columns with an empty key", async () => {
    const page = await pageText([
      ...row(100, [{ x: 72, text: "Clause" }, { x: 160, text: "Obligation" }, { x: 400, text: "Deadline" }]),
      ...row(118, [{ x: 72, text: "4.1" }, { x: 160, text: "Deliver the quarterly" }, { x: 400, text: "30 days" }]),
      ...row(130, [{ x: 160, text: "compliance report" }]),
      ...row(148, [{ x: 72, text: "4.2" }, { x: 160, text: "Notify of termination" }, { x: 400, text: "90 days" }]),
      ...row(166, [{ x: 72, text: "4.3" }, { x: 160, text: "Return all materials" }, { x: 400, text: "14 days" }]),
    ]);
    expect(tableLines(page.text)).toEqual([
      "| Clause | Obligation | Deadline |",
      "| --- | --- | --- |",
      "| 4.1 | Deliver the quarterly compliance report | 30 days |",
      "| 4.2 | Notify of termination | 90 days |",
      "| 4.3 | Return all materials | 14 days |",
    ]);
  });

  it("flattens spanning headers onto the columns beneath them", async () => {
    const cols = [170, 220, 270, 320, 390, 440, 490, 540];
    const sub = (top: number, label: string, values: string[]) =>
      row(top, [{ x: 72, text: label }, ...values.map((text, i) => ({ x: cols[i]!, text, align: "right" as const }))]);
    const page = await pageText([
      ...row(100, [{ x: 220, text: "FY2024" }, { x: 440, text: "FY2025" }]),
      ...sub(116, "Region", ["Q1", "Q2", "Q3", "Q4", "Q1", "Q2", "Q3", "Q4"]),
      ...sub(132, "North", ["10", "11", "12", "13", "14", "15", "16", "17"]),
      ...sub(148, "South", ["20", "21", "22", "23", "24", "25", "26", "27"]),
      ...sub(164, "West", ["30", "31", "32", "33", "34", "35", "36", "37"]),
    ]);
    expect(tableLines(page.text)).toEqual([
      "| Region | FY2024 Q1 | FY2024 Q2 | FY2024 Q3 | FY2024 Q4 | FY2025 Q1 | FY2025 Q2 | FY2025 Q3 | FY2025 Q4 |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| North | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 |",
      "| South | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 |",
      "| West | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 |",
    ]);
  });

  it("flattens wide spanning headers that straddle several columns", async () => {
    const cols = [200, 260, 380, 440];
    const sub = (top: number, label: string, values: string[]) =>
      row(top, [{ x: 72, text: label }, ...values.map((text, i) => ({ x: cols[i]!, text, align: "right" as const }))]);
    const page = await pageText([
      ...row(100, [{ x: 160, text: "Fiscal year 2024" }, { x: 340, text: "Fiscal year 2025" }]),
      ...sub(116, "Metric", ["H1", "H2", "H1", "H2"]),
      ...sub(132, "Orders", ["1,010", "1,120", "1,230", "1,340"]),
      ...sub(148, "Returns", ["(21)", "(19)", "(25)", "(22)"]),
      ...sub(164, "Net", ["989", "1,101", "1,205", "1,318"]),
    ]);
    expect(tableLines(page.text).slice(0, 2)).toEqual([
      "| Metric | Fiscal year 2024 H1 | Fiscal year 2024 H2 | Fiscal year 2025 H1 | Fiscal year 2025 H2 |",
      "| --- | --- | --- | --- | --- |",
    ]);
    expect(tableLines(page.text)[3]).toBe("| Returns | (21) | (19) | (25) | (22) |");
  });

  it("keeps a short prose note beside a table out of the table", async () => {
    const page = await pageText([
      ...row(100, [{ x: 72, text: "Item" }, { x: 160, text: "Units", align: "right" }, { x: 230, text: "Price", align: "right" }]),
      ...row(116, [{ x: 72, text: "Bolts" }, { x: 160, text: "1,200", align: "right" }, { x: 230, text: "0.15", align: "right" }, { x: 330, text: "Prices exclude VAT and shipping" }]),
      ...row(132, [{ x: 72, text: "Nuts" }, { x: 160, text: "900", align: "right" }, { x: 230, text: "0.09", align: "right" }]),
      ...row(148, [{ x: 72, text: "Washers" }, { x: 160, text: "4,000", align: "right" }, { x: 230, text: "0.02", align: "right" }]),
      ...row(164, [{ x: 72, text: "Screws" }, { x: 160, text: "650", align: "right" }, { x: 230, text: "0.11", align: "right" }]),
    ]);
    expect(tableLines(page.text)).toEqual([
      "| Item | Units | Price |",
      "| --- | --- | --- |",
      "| Bolts | 1,200 | 0.15 |",
      "| Nuts | 900 | 0.09 |",
      "| Washers | 4,000 | 0.02 |",
      "| Screws | 650 | 0.11 |",
    ]);
    expect(page.text).toContain("Prices exclude VAT and shipping");
  });

  it("reads a table on a rotated landscape page in the right order", async () => {
    const page = await pageText(
      [
        ...quarterRow(100, "Region", ["Q1", "Q2", "Q3", "Q4"]),
        ...quarterRow(116, "North", ["1.5", "2.5", "3.5", "4.5"]),
        ...quarterRow(132, "South", ["5.5", "6.5", "7.5", "8.5"]),
      ],
      90,
    );
    expect(tableLines(page.text)).toEqual([
      "| Region | Q1 | Q2 | Q3 | Q4 |",
      "| --- | --- | --- | --- | --- |",
      "| North | 1.5 | 2.5 | 3.5 | 4.5 |",
      "| South | 5.5 | 6.5 | 7.5 | 8.5 |",
    ]);
  });

  it("does not mistake ordinary prose for a table", async () => {
    const page = await pageText(
      prose(100, [
        "The supplier shall deliver the goods within thirty days of the order date",
        "and shall bear all costs of transport, insurance and customs clearance",
        "unless the parties agree otherwise in writing before the order is placed.",
      ]),
    );
    expect(page.tableCount).toBe(0);
    expect(page.text).not.toContain("|");
  });
});

describe("findTables", () => {
  const line = (y: number, cells: [number, number, string][]): TextLine => ({
    y,
    size: 10,
    segments: cells.map(([x0, x1, text]) => ({ x0, x1, text })),
  });

  it("needs at least three rows sharing three columns", () => {
    const two = [line(0, [[0, 30, "A"], [100, 120, "B"], [200, 220, "C"]]), line(14, [[0, 30, "1"], [100, 120, "2"], [200, 220, "3"]])];
    expect(findTables(two)).toEqual([]);
    const narrow = [0, 14, 28, 42].map((y) => line(y, [[0, 30, "k"], [100, 120, "v"]]));
    expect(findTables(narrow)).toEqual([]);
  });

  it("clusters right-aligned numbers by their shared right edge", () => {
    const lines = [
      line(0, [[0, 40, "Name"], [180, 200, "Q1"], [280, 300, "Q2"]]),
      line(14, [[0, 40, "A"], [150, 200, "12,345.6"], [290, 300, "7"]]),
      line(28, [[0, 40, "B"], [194, 200, "9"], [250, 300, "1,000,000"]]),
    ];
    const [table] = findTables(lines);
    expect(table?.header).toEqual(["Name", "Q1", "Q2"]);
    expect(table?.rows).toEqual([
      ["A", "12,345.6", "7"],
      ["B", "9", "1,000,000"],
    ]);
  });
});
