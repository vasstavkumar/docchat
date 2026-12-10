import type { Chunk, ParsedDocument } from "./types.js";

type ChunkOptions = { targetTokens?: number; maxTokens?: number; overlapTokens?: number };

type Piece = { text: string; page: number };
type Heading = { kind: "heading"; level: number; text: string; page: number };
type Para = { kind: "para"; text: string; page: number };
type Table = { kind: "table"; caption: string; header: string; rows: Piece[]; page: number };
type Block = Heading | Para | Table;

const CAPTION_CHARS = 200;
const RUNNING_LINE_CHARS = 80;

export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

const isTable = (text: string) => /^\|.*\|\n\|( ?:?-+:? ?\|)+/.test(text);
const sentences = (text: string) => text.split(/(?<=[.!?]["')\]]?)\s+(?=[\p{Lu}\d"'(\[])/u);

function toBlocks(doc: ParsedDocument): Block[] {
  const blocks: Block[] = [];
  for (const page of doc.pages) {
    for (const raw of page.text.split(/\n[ \t]*\n/)) {
      if (!raw.trim()) continue;
      if (isTable(raw.trim())) {
        const [head, sep, ...rows] = raw.trim().split("\n");
        blocks.push({ kind: "table", caption: "", header: `${head}\n${sep}`, rows: rows.map((text) => ({ text, page: page.number })), page: page.number });
        continue;
      }
      let para: string[] = [];
      const flush = () => {
        if (para.join("").trim()) blocks.push({ kind: "para", text: para.join("\n").trim(), page: page.number });
        para = [];
      };
      for (const line of raw.split("\n")) {
        const heading = /^(#{1,6})\s+(.+)$/.exec(line);
        if (heading) {
          flush();
          blocks.push({ kind: "heading", level: heading[1]!.length, text: heading[2]!.trim(), page: page.number });
        } else para.push(line);
      }
      flush();
    }
  }
  return blocks;
}

function attachCaptions(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    const prev = out.at(-1);
    if (block.kind === "table" && prev && prev.page === block.page) {
      if (prev.kind === "heading") block.caption = prev.text;
      else if (prev.kind === "para" && prev.text.length <= CAPTION_CHARS) {
        block.caption = prev.text;
        out.pop();
      } else if (prev.kind === "para") {
        const last = sentences(prev.text).at(-1) ?? "";
        if (last.length <= CAPTION_CHARS) block.caption = last;
      }
    }
    out.push(block);
  }
  return out;
}

// A table that ends one page and restarts with the same header on the next is one table; short running lines between are set aside.
function joinContinuedTables(blocks: Block[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i++]!;
    out.push(block);
    if (block.kind !== "table") continue;
    for (;;) {
      const lastPage = block.rows.at(-1)?.page ?? block.page;
      let j = i;
      while (j < i + 2 && blocks[j]?.kind === "para" && blocks[j]!.page === lastPage + 1 && (blocks[j] as Para).text.length <= RUNNING_LINE_CHARS) j++;
      const next = blocks[j];
      if (next?.kind !== "table" || next.page !== lastPage + 1 || next.header !== block.header) break;
      block.rows.push(...next.rows);
      out.push(...blocks.slice(i, j));
      i = j + 1;
    }
  }
  return out;
}

function splitLong(text: string, maxChars: number, targetChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const parts: string[] = [];
  let current = "";
  const words = (s: string) => {
    for (const word of s.split(/\s+/)) {
      if (current && current.length + word.length + 1 > targetChars) {
        parts.push(current);
        current = "";
      }
      current = current ? `${current} ${word}` : word;
    }
  };
  for (const sentence of sentences(text)) {
    if (sentence.length > maxChars) words(sentence);
    else if (current && current.length + sentence.length + 1 > targetChars) {
      parts.push(current);
      current = sentence;
    } else current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) parts.push(current);
  return parts;
}

function overlapFrom(pieces: Piece[], budgetChars: number): Piece[] {
  const last = pieces.at(-1);
  if (!last || last.text.startsWith("#")) return [];
  const taken: string[] = [];
  let size = 0;
  for (const s of sentences(last.text).reverse()) {
    const fits = size + s.length <= budgetChars || (size === 0 && s.length <= budgetChars * 2);
    if (!fits) break;
    taken.unshift(s);
    size += s.length + 1;
  }
  return taken.length ? [{ text: taken.join(" "), page: last.page }] : [];
}

export function chunkDocument(doc: ParsedDocument, opts: ChunkOptions = {}): Chunk[] {
  const target = opts.targetTokens ?? 500;
  const max = Math.max(opts.maxTokens ?? 800, target);
  const overlap = opts.overlapTokens ?? 60;

  const chunks: Chunk[] = [];
  const path: { level: number; text: string }[] = [];
  const headingPath = () => path.map((h) => h.text).join(" › ");

  let pieces: Piece[] = [];
  let fresh = 0;
  let heading = "";
  const joined = (parts: Piece[]) => parts.map((p) => p.text).join("\n\n");

  const emit = (kind: Chunk["kind"], content: string, pages: number[], chunkHeading: string) => {
    if (!content.trim()) return;
    chunks.push({ ordinal: chunks.length, pageStart: Math.min(...pages), pageEnd: Math.max(...pages), heading: chunkHeading, kind, content: content.trim() });
  };
  const flush = (withOverlap: boolean) => {
    if (fresh > 0) emit("text", joined(pieces), pieces.map((p) => p.page), heading);
    pieces = fresh > 0 && withOverlap ? overlapFrom(pieces, overlap * 4) : [];
    fresh = 0;
    heading = headingPath();
  };
  const add = (piece: Piece) => {
    if (pieces.length === 0) heading = headingPath();
    pieces.push(piece);
    fresh++;
  };

  const emitTable = (table: Table) => {
    const at = headingPath();
    const render = (rows: Piece[]) => [table.caption, [table.header, ...rows.map((r) => r.text)].join("\n")].filter(Boolean).join("\n\n");
    const pages = (rows: Piece[]) => (rows.length ? rows.map((r) => r.page) : [table.page]);
    if (estimateTokens(render(table.rows)) <= max) {
      emit("table", render(table.rows), pages(table.rows), at);
      return;
    }
    let group: Piece[] = [];
    for (const row of table.rows) {
      if (group.length && estimateTokens(render([...group, row])) > target) {
        emit("table", render(group), pages(group), at);
        group = [];
      }
      group.push(row);
    }
    if (group.length) emit("table", render(group), pages(group), at);
  };

  for (const block of attachCaptions(joinContinuedTables(toBlocks(doc)))) {
    if (block.kind === "heading") {
      while (path.length && path.at(-1)!.level >= block.level) path.pop();
      path.push({ level: block.level, text: block.text });
      if (fresh > 0 && estimateTokens(joined(pieces)) >= target / 4) flush(false);
      else if (fresh === 0) pieces = [];
      add({ text: `${"#".repeat(block.level)} ${block.text}`, page: block.page });
    } else if (block.kind === "table") {
      flush(false);
      emitTable(block);
    } else {
      for (const part of splitLong(block.text, max * 4, target * 4)) {
        if (fresh > 0 && estimateTokens(joined([...pieces, { text: part, page: block.page }])) > max) flush(true);
        add({ text: part, page: block.page });
        if (estimateTokens(joined(pieces)) >= target) flush(true);
      }
    }
  }
  flush(false);
  return chunks;
}
