function canonical(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function normalizeAnswer(text: string): string {
  return canonical(
    text
      .replace(/\*\*|__|`/g, "")
      .replace(/\[\d+\]/g, " ")
      .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
      .replace(/\s*\bpercent\b/gi, "%")
      .replace(/\s+%/g, "%"),
  );
}

export function normalizeQuote(text: string): string {
  return canonical(text.replace(/\|/g, " "));
}

const isDigit = (char: string | undefined) => char !== undefined && char >= "0" && char <= "9";

function boundedAt(text: string, term: string, index: number): boolean {
  const before = text[index - 1];
  const after = text[index + term.length];
  const afterNext = text[index + term.length + 1];
  if (isDigit(term[0]) && (isDigit(before) || (before === "." && isDigit(text[index - 2])))) return false;
  if (isDigit(term[term.length - 1])) {
    if (isDigit(after)) return false;
    if ((after === "." || after === ",") && isDigit(afterNext)) return false;
  }
  return true;
}

export function containsTerm(answer: string, term: string): boolean {
  const text = normalizeAnswer(answer);
  const needle = normalizeAnswer(term);
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + 1)) {
    if (boundedAt(text, needle, i)) return true;
  }
  return false;
}
