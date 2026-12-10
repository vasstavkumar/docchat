type Normalized = { text: string; offsets: number[] };

function normalize(source: string): Normalized {
  let text = "";
  const offsets: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (/\s/.test(char)) {
      pendingSpace = text.length > 0;
      continue;
    }
    if (pendingSpace) {
      text += " ";
      offsets.push(i);
      pendingSpace = false;
    }
    text += char.toLowerCase();
    offsets.push(i);
  }
  return { text, offsets };
}

export function findQuote(haystack: string, quote: string): { start: number; end: number } | null {
  const needle = normalize(quote).text;
  if (!needle) return null;
  const normalized = normalize(haystack);
  const index = normalized.text.indexOf(needle);
  if (index === -1) return null;
  const start = normalized.offsets[index]!;
  const end = normalized.offsets[index + needle.length - 1]! + 1;
  return { start, end };
}
