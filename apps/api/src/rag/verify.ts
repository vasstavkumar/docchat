export type Passage = {
  key: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  versionId: string;
  version: number;
  pageStart: number;
  pageEnd: number;
  content: string;
};

export type DraftSentence = { text: string; bullet?: boolean; citations: { passage: string; quote: string }[] };

export type VerifiedCitation = { marker: number; passage: Passage; quote: string };
export type VerifiedSentence = { text: string; bullet: boolean; markers: number[] };

export type Verification = {
  sentences: VerifiedSentence[];
  citations: VerifiedCitation[];
  dropped: { text: string; reason: DropReason }[];
};

export type DropReason = "no_citation" | "unknown_passage" | "quote_not_found" | "quote_too_short" | "ungrounded_number";

const MIN_QUOTE_CHARS = 12;

export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[|*_#`>]/g, " ")
    .replace(/-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function quoteFragments(quote: string): string[] {
  return quote
    .split(/\.{3}|…|\[\.\.\.\]/)
    .map(normalizeText)
    .map((f) => f.replace(/^[\s"'.,;:]+|[\s"'.,;:]+$/g, ""))
    .filter((f) => f.length > 0);
}

/** A quote may elide text with "..." but every fragment must appear in order. */
export function quoteAppearsIn(quote: string, source: string): boolean {
  const haystack = normalizeText(source);
  const fragments = quoteFragments(quote);
  if (fragments.length === 0) return false;
  let from = 0;
  for (const fragment of fragments) {
    const at = haystack.indexOf(fragment, from);
    if (at < 0) return false;
    from = at + fragment.length;
  }
  return true;
}

function quoteIsSubstantive(quote: string): boolean {
  const joined = quoteFragments(quote).join(" ");
  return joined.length >= MIN_QUOTE_CHARS || /\d/.test(joined);
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? [])
    .map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""))
    .filter((n) => n.length > 0);
}

/** Every figure in an answer sentence must come from its quotes (or the question), never from the model. */
function numbersGrounded(sentence: string, quotes: string[], question: string): boolean {
  const allowed = new Set([...quotes.flatMap(numbersIn), ...numbersIn(question)]);
  const markerFree = sentence.replace(/\[\d+\]/g, "");
  return numbersIn(markerFree).every((n) => allowed.has(n));
}

export function verifyAnswer(draft: DraftSentence[], passages: Passage[], question: string): Verification {
  const byKey = new Map(passages.map((p) => [p.key.toUpperCase(), p]));
  const markerOf = new Map<string, number>();
  const citations: VerifiedCitation[] = [];
  const sentences: VerifiedSentence[] = [];
  const dropped: Verification["dropped"] = [];

  for (const sentence of draft) {
    const text = sentence.text.replace(/\s*\[(?:P?\d+(?:,\s*P?\d+)*)\]/gi, "").trim();
    if (!text) continue;
    if (!sentence.citations?.length) {
      dropped.push({ text, reason: "no_citation" });
      continue;
    }
    const valid: { passage: Passage; quote: string }[] = [];
    let reason: DropReason = "quote_not_found";
    for (const c of sentence.citations) {
      const passage = byKey.get(String(c.passage).trim().replace(/^\[|\]$/g, "").toUpperCase());
      if (!passage) {
        reason = "unknown_passage";
        continue;
      }
      if (!quoteIsSubstantive(c.quote)) {
        reason = "quote_too_short";
        continue;
      }
      if (!quoteAppearsIn(c.quote, passage.content)) continue;
      valid.push({ passage, quote: c.quote.trim() });
    }
    if (valid.length === 0) {
      dropped.push({ text, reason });
      continue;
    }
    if (!numbersGrounded(text, valid.map((v) => v.quote), question)) {
      dropped.push({ text, reason: "ungrounded_number" });
      continue;
    }
    const markers: number[] = [];
    for (const v of valid) {
      const id = `${v.passage.chunkId}::${normalizeText(v.quote)}`;
      let marker = markerOf.get(id);
      if (marker === undefined) {
        marker = citations.length + 1;
        markerOf.set(id, marker);
        citations.push({ marker, passage: v.passage, quote: v.quote });
      }
      if (!markers.includes(marker)) markers.push(marker);
    }
    sentences.push({ text, bullet: Boolean(sentence.bullet), markers });
  }
  return { sentences, citations, dropped };
}

export function renderAnswer(sentences: VerifiedSentence[]): string {
  const lines: string[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) lines.push(paragraph.join(" "));
    paragraph = [];
  };
  for (const s of sentences) {
    const withMarkers = `${s.text}${s.markers.map((m) => ` [${m}]`).join("")}`;
    if (s.bullet) {
      flush();
      lines.push(`- ${withMarkers}`);
    } else {
      if (lines.length && lines[lines.length - 1]!.startsWith("- ")) lines.push("");
      paragraph.push(withMarkers);
    }
  }
  flush();
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}
