import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";

export type Column = { header: string; width: number; align?: "left" | "right" };

export type Block =
  | { kind: "title"; text: string }
  | { kind: "subtitle"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "para"; text: string }
  | { kind: "table"; columns: Column[]; rows: string[][]; boldLastRow?: boolean }
  | { kind: "hidden"; text: string }
  | { kind: "gap"; size: number };

export type PdfSpec = { title: string; footer: string; pages: Block[][] };

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 72;
const BOTTOM = 64;
const BODY_SIZE = 10.5;
const BODY_LEADING = 14.5;
const TABLE_SIZE = 9.5;
const TABLE_LEADING = 14;
const FIXED_DATE = new Date("2025-12-01T00:00:00Z");

type Fonts = { regular: PDFFont; bold: PDFFont };

class Cursor {
  y = PAGE_HEIGHT - MARGIN;

  constructor(
    readonly page: PDFPage,
    readonly pageNumber: number,
  ) {}

  advance(amount: number) {
    this.y -= amount;
    if (this.y < BOTTOM) throw new Error(`content overflows page ${this.pageNumber}`);
  }
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(cursor: Cursor, text: string, font: PDFFont, size: number, leading: number) {
  for (const line of wrap(text, font, size, PAGE_WIDTH - 2 * MARGIN)) {
    cursor.advance(leading);
    cursor.page.drawText(line, { x: MARGIN, y: cursor.y, size, font });
  }
}

function drawRow(cursor: Cursor, columns: Column[], cells: string[], font: PDFFont) {
  cursor.advance(TABLE_LEADING);
  let x = MARGIN;
  columns.forEach((column, i) => {
    const cell = cells[i] ?? "";
    const offset = column.align === "right" ? column.width - 8 - font.widthOfTextAtSize(cell, TABLE_SIZE) : 0;
    cursor.page.drawText(cell, { x: x + offset, y: cursor.y, size: TABLE_SIZE, font });
    x += column.width;
  });
}

function drawRule(cursor: Cursor, width: number) {
  const y = cursor.y - 4;
  cursor.page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + width, y }, thickness: 0.6 });
}

function drawTable(cursor: Cursor, block: Extract<Block, { kind: "table" }>, fonts: Fonts) {
  const width = block.columns.reduce((sum, c) => sum + c.width, 0);
  drawRow(cursor, block.columns, block.columns.map((c) => c.header), fonts.bold);
  drawRule(cursor, width);
  cursor.advance(3);
  block.rows.forEach((row, i) => {
    const isTotal = block.boldLastRow === true && i === block.rows.length - 1;
    if (isTotal) drawRule(cursor, width);
    drawRow(cursor, block.columns, row, isTotal ? fonts.bold : fonts.regular);
  });
  cursor.advance(8);
}

function drawBlock(cursor: Cursor, block: Block, fonts: Fonts) {
  switch (block.kind) {
    case "title":
      drawWrapped(cursor, block.text, fonts.bold, 20, 26);
      cursor.advance(6);
      return;
    case "subtitle":
      drawWrapped(cursor, block.text, fonts.regular, 12, 17);
      cursor.advance(4);
      return;
    case "heading":
      cursor.advance(8);
      drawWrapped(cursor, block.text, fonts.bold, 12.5, 17);
      cursor.advance(2);
      return;
    case "para":
      drawWrapped(cursor, block.text, fonts.regular, BODY_SIZE, BODY_LEADING);
      cursor.advance(6);
      return;
    case "table":
      drawTable(cursor, block, fonts);
      return;
    case "hidden":
      cursor.page.drawText(block.text, {
        x: MARGIN,
        y: BOTTOM - 12,
        size: 3.5,
        font: fonts.regular,
        color: rgb(0.985, 0.985, 0.985),
      });
      return;
    case "gap":
      cursor.advance(block.size);
      return;
  }
}

export async function renderPdf(spec: PdfSpec): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(spec.title);
  doc.setProducer("docchat eval fixtures");
  doc.setCreator("docchat eval fixtures");
  doc.setCreationDate(FIXED_DATE);
  doc.setModificationDate(FIXED_DATE);
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  spec.pages.forEach((blocks, i) => {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    const cursor = new Cursor(page, i + 1);
    for (const block of blocks) drawBlock(cursor, block, fonts);
    const footer = `${spec.footer}  |  Page ${i + 1} of ${spec.pages.length}`;
    page.drawText(footer, { x: MARGIN, y: 36, size: 8, font: fonts.regular, color: rgb(0.4, 0.4, 0.4) });
  });
  return doc.save();
}
