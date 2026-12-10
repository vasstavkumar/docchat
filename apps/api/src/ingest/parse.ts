import { fileTypeFromBuffer } from "file-type";
import mammoth from "mammoth";
import { parsePdf } from "./pdf.js";
import { renderMarkdownTable } from "./tables.js";
import {
  TooManyPagesError,
  UnreadableDocumentError,
  UnsupportedFileError,
  type ParseOptions,
  type ParsedDocument,
  type ParsedPage,
  type SupportedMime,
} from "./types.js";

export { TooManyPagesError, UnreadableDocumentError, UnsupportedFileError };
export type { ParsedDocument, ParsedPage, SupportedMime };

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PSEUDO_PAGE_CHARS = 3000;
const TEXT_EXTENSIONS: Record<string, SupportedMime> = { txt: "text/plain", md: "text/markdown", markdown: "text/markdown" };

function isUtf8Text(buf: Buffer): boolean {
  if (buf.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

export async function detectMime(buf: Buffer, filename: string): Promise<SupportedMime> {
  if (buf.length === 0) throw new UnsupportedFileError("This file is empty.");
  const sniffed = await fileTypeFromBuffer(buf);
  if (sniffed?.mime === "application/pdf") return "application/pdf";
  if (sniffed?.mime === DOCX) return DOCX;
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const textMime = TEXT_EXTENSIONS[ext];
  if (!sniffed && textMime && isUtf8Text(buf)) return textMime;
  throw new UnsupportedFileError();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
  });
}

function htmlToMarkdown(html: string): string[] {
  const blocks: string[] = [];
  const lists: { ordered: boolean; count: number }[] = [];
  let text = "";
  let tableDepth = 0;
  let rows: string[][] = [];
  let row: string[] | null = null;
  let cell: string | null = null;

  const take = () => {
    const out = text.replace(/\s+/g, " ").trim();
    text = "";
    return out;
  };
  const push = (block: string) => {
    if (block) blocks.push(block);
  };

  for (const [, closing, rawTag, content] of html.matchAll(/<(\/?)([a-zA-Z0-9]+)[^>]*>|([^<]+)/g)) {
    if (content !== undefined) {
      const decoded = decodeEntities(content);
      if (cell !== null) cell += decoded;
      else text += decoded;
      continue;
    }
    const tag = rawTag!.toLowerCase();
    const open = closing === "";
    if (tag === "table") {
      tableDepth += open ? 1 : -1;
      if (open && tableDepth === 1) {
        push(take());
        rows = [];
      } else if (!open && tableDepth === 0 && rows.length) {
        const width = Math.max(...rows.map((r) => r.length));
        const padded = rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
        push(renderMarkdownTable(padded[0]!, padded.slice(1)));
      }
    } else if (tableDepth > 1) {
      if (cell !== null && /^(p|br|td|th|li)$/.test(tag)) cell += " ";
    } else if (tableDepth === 1 && tag === "tr") {
      if (open) row = [];
      else if (row) rows.push(row);
    } else if (tableDepth === 1 && (tag === "td" || tag === "th")) {
      if (open) cell = "";
      else if (row && cell !== null) {
        row.push(cell.replace(/\s+/g, " ").trim());
        cell = null;
      }
    } else if (cell !== null) {
      if (tag === "p" || tag === "br" || tag === "li") cell += " ";
    } else if (/^h[1-6]$/.test(tag)) {
      if (open) push(take());
      else push(`${"#".repeat(Number(tag[1]))} ${take()}`);
    } else if (tag === "ul" || tag === "ol") {
      if (open) lists.push({ ordered: tag === "ol", count: 0 });
      else lists.pop();
    } else if (tag === "li") {
      if (open) push(take());
      else {
        const list = lists.at(-1);
        const marker = list?.ordered ? `${++list.count}.` : "-";
        const body = take();
        if (body) push(`${"  ".repeat(Math.max(lists.length - 1, 0))}${marker} ${body}`);
      }
    } else if (tag === "p") {
      push(take());
    } else if (tag === "br") {
      text += " ";
    }
  }
  push(take());
  return blocks;
}

const isTableBlock = (block: string) => /^\|.*\|\n\|( ?-+ ?\|)+/.test(block);

function textHeading(block: string): string {
  if (block.includes("\n") || block.length > 100 || /[.;:,]$/.test(block)) return block;
  const numbered = /^(\d{1,2}(?:\.\d{1,2})*)\.?\s+\p{Lu}/u.exec(block);
  if (numbered) return `${"#".repeat(Math.min(numbered[1]!.split(".").length + 1, 6))} ${block}`;
  const letters = (block.match(/\p{L}/gu) ?? []).length;
  return letters >= 4 && !/\p{Ll}/u.test(block) ? `## ${block}` : block;
}

function paginate(blocks: string[], opts: ParseOptions): ParsedDocument {
  const groups: string[][] = [];
  let size = 0;
  for (const block of blocks) {
    const current = groups.at(-1);
    if (!current || (size > 0 && size + block.length > PSEUDO_PAGE_CHARS)) {
      groups.push([block]);
      size = block.length;
    } else {
      current.push(block);
      size += block.length + 2;
    }
  }
  if (opts.maxPages !== undefined && groups.length > opts.maxPages) throw new TooManyPagesError(groups.length, opts.maxPages);
  const pages: ParsedPage[] = groups.map((group, i) => ({
    number: i + 1,
    text: group.join("\n\n"),
    hasTextLayer: true,
    tableCount: group.filter(isTableBlock).length,
  }));
  pages.forEach((page) => opts.onProgress?.(page.number, pages.length));
  const title = blocks.find((b) => b.startsWith("# "))?.slice(2).trim() || null;
  return { pages, title };
}

async function docxBlocks(buf: Buffer): Promise<string[]> {
  try {
    const { value } = await mammoth.convertToHtml({ buffer: buf });
    return htmlToMarkdown(value);
  } catch {
    throw new UnreadableDocumentError("We couldn't read this Word document. It may be damaged or password-protected.");
  }
}

function textBlocks(buf: Buffer, markdown: boolean): string[] {
  return buf
    .toString("utf8")
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((b) => b.replace(/\s+$/, "").replace(/^\n+/, ""))
    .filter((b) => b.trim())
    .map((b) => (markdown ? b : textHeading(b.trim())));
}

export async function parseDocument(buf: Buffer, mime: SupportedMime, opts: ParseOptions = {}): Promise<ParsedDocument> {
  switch (mime) {
    case "application/pdf":
      return parsePdf(buf, opts);
    case DOCX:
      return paginate(await docxBlocks(buf), opts);
    case "text/plain":
      return paginate(textBlocks(buf, false), opts);
    case "text/markdown":
      return paginate(textBlocks(buf, true), opts);
  }
}
