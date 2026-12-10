import { getDocument, InvalidPDFException, PasswordException, Util, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PDFDocumentProxy, PDFPageProxy, TextItem } from "pdfjs-dist/types/src/display/api.js";
import { findTables, renderMarkdownTable, sameLayout, type Band, type DetectedTable, type Segment, type TextLine } from "./tables.js";
import { TooManyPagesError, UnreadableDocumentError, type ParseOptions, type ParsedDocument, type ParsedPage } from "./types.js";

type Item = { x0: number; x1: number; y: number; size: number; text: string };
type Line = TextLine & { text: string };
type OpenTable = { bands: Band[]; header: string[] };

const MIN_TEXT_CHARS = 20;
const SPACE_GAP = 0.18;
const CELL_GAP = 0.8;
const PAGE_NUMBER = /^(page\s+)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$|^[-–]\s*\d{1,4}\s*[-–]$/i;
const NUMBERED_HEADING = /^(\d{1,2}(?:\.\d{1,2})*)\.?\s+\p{Lu}/u;

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * q)] ?? 0;
}

const median = (values: number[]) => quantile(values, 0.5);

function splitPadded(item: Item): Item[] {
  const parts = item.text.split(/(\s{3,})/);
  if (parts.length === 1) return [item];
  const perChar = (item.x1 - item.x0) / item.text.length;
  const out: Item[] = [];
  let offset = 0;
  for (const part of parts) {
    if (part.trim()) out.push({ ...item, text: part, x0: item.x0 + offset * perChar, x1: item.x0 + (offset + part.length) * perChar });
    offset += part.length;
  }
  return out;
}

async function pageItems(page: PDFPageProxy): Promise<Item[]> {
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items: Item[] = [];
  for (const raw of content.items) {
    if (!("str" in raw)) continue;
    const item = raw as TextItem;
    if (!item.str.trim()) continue;
    const [a, b, c, d, e, f] = Util.transform(viewport.transform, item.transform) as number[];
    if (a! <= 0 || Math.abs(b!) > Math.abs(a!)) continue;
    const size = Math.hypot(c!, d!) || item.height;
    items.push(...splitPadded({ x0: e!, x1: e! + item.width, y: f!, size, text: item.str }));
  }
  return items;
}

function groupLines(items: Item[]): Item[][] {
  const sorted = [...items].sort((p, q) => p.y - q.y || p.x0 - q.x0);
  const lines: { y: number; size: number; items: Item[] }[] = [];
  for (const item of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(item.y - line.y) <= 0.5 * Math.max(item.size, line.size)) {
      line.items.push(item);
      line.size = Math.max(line.size, item.size);
    } else lines.push({ y: item.y, size: item.size, items: [item] });
  }
  return lines.map((l) => l.items.sort((p, q) => p.x0 - q.x0));
}

function toLine(items: Item[]): Line {
  const segments: Segment[] = [];
  let size = 0;
  let prev: Item | undefined;
  for (const item of items) {
    const seg = segments.at(-1);
    const gap = prev ? item.x0 - prev.x1 : Infinity;
    const em = Math.max(item.size, prev?.size ?? 0);
    if (seg && gap < CELL_GAP * em) {
      const space = gap > SPACE_GAP * em && !/\s$/.test(seg.text) && !/^\s/.test(item.text);
      seg.text += (space ? " " : "") + item.text;
      seg.x1 = Math.max(seg.x1, item.x1);
    } else segments.push({ x0: item.x0, x1: item.x1, text: item.text });
    prev = item;
  }
  const sizes = new Map<number, number>();
  for (const item of items) sizes.set(item.size, (sizes.get(item.size) ?? 0) + item.text.length);
  for (const [s, chars] of sizes) if (chars > (sizes.get(size) ?? 0)) size = s;

  const merged: Segment[] = [];
  for (const seg of segments) {
    seg.text = seg.text.replace(/\s+/g, " ").trim();
    const last = merged.at(-1);
    if (last && (/^[$€£¥]$/.test(last.text) || /^%$/.test(seg.text))) {
      last.text = `${last.text}${/^%$/.test(seg.text) ? "" : " "}${seg.text}`;
      last.x1 = seg.x1;
    } else merged.push(seg);
  }
  return { y: items[0]!.y, size, segments: merged, text: merged.map((s) => s.text).join(" ") };
}

function columnSplit(items: Item[], width: number): Item[][] {
  const chars = (list: Item[]) => list.reduce((n, i) => n + i.text.length, 0);
  const total = chars(items);
  let best = { x: 0, crossing: Infinity };
  for (let x = width * 0.3; x <= width * 0.7; x += 2) {
    const crossing = chars(items.filter((i) => i.x0 < x && i.x1 > x));
    if (crossing < best.crossing) best = { x, crossing };
  }
  if (best.crossing > total * 0.05) return [items];
  const left = items.filter((i) => i.x0 < best.x);
  const right = items.filter((i) => i.x0 >= best.x);
  const proseLike = (list: Item[]) => {
    const lines = groupLines(list).map(toLine);
    return lines.length >= 5 && chars(list) / lines.length >= 30;
  };
  if (chars(left) < total * 0.25 || chars(right) < total * 0.25) return [items];
  return proseLike(left) && proseLike(right) ? [left, right] : [items];
}

function headingLevel(line: Line, bodySize: number): number {
  const text = line.text;
  if (text.length > 120 || !/\p{L}/u.test(text)) return 0;
  const words = text.split(" ").length;
  const numbered = NUMBERED_HEADING.exec(text);
  const numberedLevel = numbered && words <= 12 && !/[.;:,]$/.test(text) ? Math.min(numbered[1]!.split(".").length + 1, 6) : 0;
  if (bodySize > 0 && line.size >= bodySize * 1.6) return 1;
  if (bodySize > 0 && line.size >= bodySize * 1.18) return numberedLevel || 2;
  if (numberedLevel) return numberedLevel;
  const allCaps = (text.match(/\p{L}/gu) ?? []).length >= 4 && !/\p{Ll}/u.test(text) && words <= 8 && !/[.;,]$/.test(text);
  return allCaps ? 2 : 0;
}

function joinLines(lines: string[]): string {
  return lines.reduce((acc, line) => (/\p{L}-$/u.test(acc) && /^\p{Ll}/u.test(line) ? acc.slice(0, -1) + line : `${acc} ${line}`));
}

type PageResult = { text: string; tableCount: number; bodySize: number; tail: OpenTable | null };

function stripPageNumbers(lines: Line[]): Line[] {
  let start = 0;
  let end = lines.length;
  while (start < end && PAGE_NUMBER.test(lines[start]!.text)) start++;
  while (end > start && PAGE_NUMBER.test(lines[end - 1]!.text)) end--;
  return lines.slice(start, end);
}

function renderPage(columns: Line[][], fallbackBodySize: number, open: OpenTable | null): PageResult {
  const lines: Line[] = [];
  const tables: DetectedTable[] = [];
  for (const column of columns.map(stripPageNumbers)) {
    const offset = lines.length;
    tables.push(...findTables(column).map((t) => ({ ...t, start: t.start + offset, end: t.end + offset })));
    lines.push(...column);
  }
  const tableAt = new Map(tables.map((t) => [t.start, t]));
  const inTable = new Set(tables.flatMap((t) => Array.from({ length: t.end - t.start }, (_, k) => t.start + k)));

  const prose = lines.filter((_, i) => !inTable.has(i));
  const proseChars = prose.reduce((n, l) => n + l.text.length, 0);
  const sizeByChars = (list: Line[]) => median(list.flatMap((l) => Array<number>(Math.min(l.text.length, 200)).fill(l.size)));
  const bodySize = proseChars >= 200 ? sizeByChars(prose) : fallbackBodySize || sizeByChars(lines);
  const gaps = prose.slice(1).flatMap((l, i) => {
    const prev = prose[i]!;
    const gap = l.y - prev.y;
    return gap > 0 && gap <= 3 * l.size && Math.abs(l.size - prev.size) < 0.5 ? [gap] : [];
  });
  const lineStep = gaps.length ? quantile(gaps, 0.25) : 1.25 * (bodySize || 10);

  const blocks: string[] = [];
  let paragraph: Line[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push(joinLines(paragraph.map((l) => l.text)));
    paragraph = [];
  };

  let tail: OpenTable | null = null;
  let tablesSeen = 0;
  let lastHeading: { line: Line; level: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const table = tableAt.get(i);
    if (table) {
      const above = lines[i - 1];
      const caption = above && paragraph.at(-1) === above && above.text.length <= 150 ? paragraph.pop() : undefined;
      flush();
      if (caption) blocks.push(caption.text);
      const continues = open && tablesSeen === 0 && blocks.length <= 2 && blocks.every((b) => b.length <= 80) && sameLayout(open.bands, table.bands);
      if (continues && table.header.join("|") !== open.header.join("|")) {
        table.rows.unshift(table.header);
        table.header = open.header;
      }
      blocks.push(renderMarkdownTable(table.header, table.rows));
      if (table.aside.length) blocks.push(table.aside.join(" "));
      tail = table.aside.length ? null : { bands: table.bands, header: table.header };
      tablesSeen++;
      lastHeading = null;
      i = table.end - 1;
      continue;
    }
    const line = lines[i]!;
    const prev = lines[i - 1];
    const level = headingLevel(line, bodySize);
    const wrapsHeading =
      level > 0 &&
      prev !== undefined &&
      lastHeading !== null &&
      lastHeading.line === prev &&
      lastHeading.level === level &&
      line.size >= bodySize * 1.18 &&
      Math.abs(line.size - prev.size) < 0.5 &&
      line.y - prev.y <= 1.6 * line.size &&
      !NUMBERED_HEADING.test(line.text);
    if (wrapsHeading) {
      blocks[blocks.length - 1] += ` ${line.text}`;
      lastHeading = { line, level };
    } else if (level) {
      flush();
      blocks.push(`${"#".repeat(level)} ${line.text}`);
      lastHeading = { line, level };
    } else {
      const sizeChange = prev && Math.abs(line.size - prev.size) > 0.15 * line.size;
      if (!prev || inTable.has(i - 1) || sizeChange || line.y < prev.y || line.y - prev.y > 1.4 * lineStep) flush();
      paragraph.push(line);
      lastHeading = null;
    }
    tail = null;
  }
  flush();
  return { text: blocks.join("\n\n"), tableCount: tables.length, bodySize, tail };
}

async function openPdf(buf: Buffer): Promise<PDFDocumentProxy> {
  try {
    return await getDocument({
      data: new Uint8Array(buf),
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: VerbosityLevel.ERRORS,
    }).promise;
  } catch (err) {
    if (err instanceof PasswordException) throw new UnreadableDocumentError("This PDF is password-protected. Remove the password and upload it again.");
    if (err instanceof InvalidPDFException) throw new UnreadableDocumentError("This PDF appears to be damaged and can't be read.");
    throw new UnreadableDocumentError();
  }
}

async function readPage(pdf: PDFDocumentProxy, n: number): Promise<{ items: Item[]; width: number }> {
  try {
    const page = await pdf.getPage(n);
    const items = await pageItems(page);
    const width = page.getViewport({ scale: 1 }).width;
    page.cleanup();
    return { items, width };
  } catch {
    throw new UnreadableDocumentError(`Page ${n} of this PDF is damaged and can't be read.`);
  }
}

function usableTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.trim();
  if (!title || /^untitled/i.test(title) || /\.(docx?|pdf|txt|md|indd|pptx?)$/i.test(title)) return null;
  return title;
}

export async function parsePdf(buf: Buffer, opts: ParseOptions = {}): Promise<ParsedDocument> {
  const pdf = await openPdf(buf);
  try {
    const total = pdf.numPages;
    if (opts.maxPages !== undefined && total > opts.maxPages) throw new TooManyPagesError(total, opts.maxPages);
    const meta = await pdf.getMetadata().catch(() => null);
    let title = usableTitle((meta?.info as Record<string, unknown> | undefined)?.Title);

    const pages: ParsedPage[] = [];
    let bodySize = 0;
    let open: OpenTable | null = null;
    for (let n = 1; n <= total; n++) {
      const { items, width } = await readPage(pdf, n);
      const chars = items.reduce((sum, i) => sum + i.text.replace(/\s/g, "").length, 0);
      if (chars <= MIN_TEXT_CHARS) {
        pages.push({ number: n, text: "", hasTextLayer: false, tableCount: 0 });
        open = null;
      } else {
        const columns = columnSplit(items, width).map((col) => groupLines(col).map(toLine));
        const result = renderPage(columns, bodySize, open);
        bodySize = result.bodySize;
        open = result.tail;
        pages.push({ number: n, text: result.text, hasTextLayer: true, tableCount: result.tableCount });
        if (n === 1) title ??= /^# (.+)$/m.exec(result.text)?.[1] ?? null;
      }
      opts.onProgress?.(n, total);
    }
    return { pages, title };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
