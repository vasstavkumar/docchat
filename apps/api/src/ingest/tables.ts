export type Segment = { x0: number; x1: number; text: string };
export type TextLine = { y: number; size: number; segments: Segment[] };
export type Band = { x0: number; x1: number };

export type DetectedTable = {
  start: number;
  end: number;
  bands: Band[];
  header: string[];
  rows: string[][];
  aside: string[];
};

type Row = { y: number; segs: Segment[] };

const TOL = 1.5;
const MAX_HEADER_LINES = 2;

const isNumeric = (text: string) => /\d/.test(text) && !/\p{L}/u.test(text);
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
const overlaps = (s: Band, b: Band) => s.x0 <= b.x1 + TOL && s.x1 >= b.x0 - TOL;
const multiCell = (rows: Row[]) => rows.filter((r) => r.segs.length >= 2).length;

// Columns are the union of overlapping cell extents, so left-, right- and centre-aligned cells all collapse into one band.
function mergeBands(segments: Segment[]): Band[] {
  const sorted = [...segments].sort((a, b) => a.x0 - b.x0);
  const bands: Band[] = [];
  for (const s of sorted) {
    const last = bands.at(-1);
    if (last && s.x0 <= last.x1 + TOL) last.x1 = Math.max(last.x1, s.x1);
    else bands.push({ x0: s.x0, x1: s.x1 });
  }
  return bands;
}

const bandsOf = (rows: Row[]) => mergeBands(rows.flatMap((r) => r.segs));
const bandOf = (bands: Band[], s: Segment) => bands.findIndex((b) => s.x0 >= b.x0 - TOL && s.x0 <= b.x1 + TOL);

function eachCellOwnBand(bands: Band[], rows: Row[]): boolean {
  return rows.every((row) => {
    const idx = row.segs.map((s) => bandOf(bands, s));
    return !idx.includes(-1) && new Set(idx).size === idx.length;
  });
}

function growRun(lines: TextLine[], start: number): { end: number; rows: Row[] } | null {
  const first = lines[start];
  if (!first || first.segments.length < 2) return null;
  const rows: Row[] = [{ y: first.y, segs: first.segments }];
  let bandCount = first.segments.length;
  let end = start + 1;
  for (let j = start + 1; j < lines.length; j++) {
    const line = lines[j]!;
    const prev = lines[j - 1]!;
    if (line.y - prev.y > 3 * Math.max(line.size, prev.size)) break;
    const candidate = [...rows, { y: line.y, segs: line.segments }];
    const bands = bandsOf(candidate);
    if (line.segments.length === 1 && bands.length !== bandCount) break;
    if (!eachCellOwnBand(bands, candidate)) break;
    rows.push({ y: line.y, segs: line.segments });
    bandCount = bands.length;
    if (line.segments.length >= 2) end = j + 1;
  }
  return { end, rows: rows.slice(0, end - start) };
}

function usage(bands: Band[], rows: Row[]): number[] {
  const counts = bands.map(() => 0);
  for (const row of rows) for (const s of row.segs) counts[bandOf(bands, s)]! += 1;
  return counts;
}

function sharedColumns(rows: Row[]): number {
  const bands = bandsOf(rows);
  const needed = Math.max(2, Math.ceil(multiCell(rows) / 2));
  return usage(bands, rows).filter((u) => u >= needed).length;
}

function splitAside(rows: Row[]): { rows: Row[]; aside: string[] } {
  const bands = bandsOf(rows);
  const counts = usage(bands, rows);
  const asideBands = [0, bands.length - 1].filter((k) => {
    const cells = rows.flatMap((r) => r.segs.filter((s) => bandOf(bands, s) === k));
    return counts[k]! <= multiCell(rows) / 3 && cells.every((s) => wordCount(s.text) >= 4);
  });
  if (asideBands.length === 0) return { rows, aside: [] };
  const isAside = (s: Segment) => asideBands.includes(bandOf(bands, s));
  return {
    rows: rows.map((r) => ({ y: r.y, segs: r.segs.filter((s) => !isAside(s)) })).filter((r) => r.segs.length > 0),
    aside: rows.flatMap((r) => r.segs.filter(isAside).map((s) => s.text)),
  };
}

function spanLabels(bands: Band[], segs: Segment[]): string[] {
  return bands.map((b, k) => {
    const hit = segs.find((s) => overlaps(s, b));
    if (hit) return hit.text;
    if (k === 0) return "";
    const centre = (b.x0 + b.x1) / 2;
    const distance = (s: Segment) => Math.max(s.x0 - centre, centre - s.x1, 0);
    return segs.reduce((best, s) => (distance(s) < distance(best) ? s : best)).text;
  });
}

function toCells(bands: Band[], segs: Segment[]): string[] {
  const cells = bands.map(() => "");
  for (const s of segs) cells[bandOf(bands, s)] = s.text;
  return cells;
}

const filled = (cells: string[]) => cells.filter((c) => c !== "").length;
const join = (a: string, b: string) => (a && b ? `${a} ${b}` : a || b);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function isHeaderLineAbove(line: TextLine, below: TextLine, bands: Band[]): boolean {
  if (below.y - line.y > 3 * Math.max(line.size, below.size)) return false;
  const left = bands[0]!.x0 - TOL;
  const right = bands.at(-1)!.x1 + TOL;
  const inside = line.segments.every((s) => s.x0 >= left && s.x1 <= right && !isNumeric(s.text));
  const overData = line.segments.length >= 2 || line.segments[0]!.x0 > bands[0]!.x1 + TOL;
  return inside && overData;
}

function mergeContinuations(bands: Band[], header: { y: number; cells: string[] }, body: { y: number; cells: string[] }[]): string[][] {
  const step = median(body.slice(1).map((r, i) => r.y - body[i]!.y));
  const tight = (upper: number, lower: number) => step > 0 && lower - upper < 0.75 * step;
  const out = [header];
  let carriedKey = "";
  body.forEach((row, i) => {
    const prev = out.at(-1)!;
    const cells = [...row.cells];
    const intoHeader = out.length === 1;
    const keyOnly = cells[0] !== "" && filled(cells) === 1;
    const next = body[i + 1];
    if (cells[0] === "" && filled(cells) < bands.length - 1 && (!intoHeader || cells.every((c) => !isNumeric(c)))) {
      prev.cells = prev.cells.map((c, k) => join(c, cells[k]!));
    } else if (keyOnly && !intoHeader && tight(prev.y, row.y)) {
      prev.cells[0] = join(prev.cells[0]!, cells[0]!);
    } else if (keyOnly && next && next.cells[0] !== "" && tight(row.y, next.y)) {
      carriedKey = join(carriedKey, cells[0]!);
    } else {
      cells[0] = join(carriedKey, cells[0]!);
      carriedKey = "";
      out.push({ y: row.y, cells });
    }
  });
  return out.slice(1).map((r) => r.cells);
}

function buildTable(lines: TextLine[], start: number, end: number, floor: number, runRows: Row[], aside: string[]): DetectedTable {
  const bands = bandsOf(runRows);
  const rows = [...runRows];

  const headerLines: Segment[][] = [];
  let first = start;
  while (headerLines.length < MAX_HEADER_LINES && first > floor && isHeaderLineAbove(lines[first - 1]!, lines[first]!, bands)) {
    first -= 1;
    headerLines.unshift(lines[first]!.segments);
  }
  while (headerLines.length < MAX_HEADER_LINES && rows.length > 3) {
    const top = toCells(bands, rows[0]!.segs);
    const next = toCells(bands, rows[1]!.segs);
    if (filled(top) >= filled(next) || [...top, ...next].some(isNumeric)) break;
    headerLines.push(rows.shift()!.segs);
  }

  const [base, ...body] = rows.map((r) => ({ y: r.y, cells: toCells(bands, r.segs) }));
  const labels = headerLines.map((segs) => spanLabels(bands, segs));
  const header = base!.cells.map((cell, k) => [...labels.map((l) => l[k]!), cell].filter(Boolean).join(" "));
  return { start: first, end, bands, header, rows: mergeContinuations(bands, { y: base!.y, cells: header }, body), aside };
}

export function findTables(lines: TextLine[]): DetectedTable[] {
  const tables: DetectedTable[] = [];
  let i = 0;
  while (i < lines.length) {
    const run = growRun(lines, i);
    const { rows, aside } = run ? splitAside(run.rows) : { rows: [], aside: [] };
    if (!run || multiCell(rows) < 3 || sharedColumns(rows) < 3) {
      i += 1;
      continue;
    }
    tables.push(buildTable(lines, i, run.end, tables.at(-1)?.end ?? 0, rows, aside));
    i = run.end;
  }
  return tables;
}

export function sameLayout(a: Band[], b: Band[]): boolean {
  return a.length === b.length && a.every((band, k) => overlaps(band, b[k]!));
}

export function renderMarkdownTable(header: string[], rows: string[][]): string {
  const cell = (c: string) => c.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
  const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}
