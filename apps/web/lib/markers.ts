const MARKER_GROUP = /\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g;

export const CITATION_HREF_PREFIX = "#cite-";

export function linkCitationMarkers(content: string, markers: Set<number>): string {
  return content.replace(MARKER_GROUP, (match, group: string) => {
    const numbers = group.split(",").map((part) => Number(part.trim()));
    if (!numbers.every((n) => markers.has(n))) return match;
    return numbers.map((n) => `[${n}](${CITATION_HREF_PREFIX}${n})`).join("");
  });
}

export function markerFromHref(href: string | undefined): number | null {
  if (!href?.startsWith(CITATION_HREF_PREFIX)) return null;
  const marker = Number(href.slice(CITATION_HREF_PREFIX.length));
  return Number.isInteger(marker) ? marker : null;
}
