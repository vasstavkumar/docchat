import { formatPages } from "@/lib/format";
import type { Citation } from "@/lib/types";

type CitationPillProps = { citation: Citation; active: boolean; onClick: () => void };

export function CitationPill({ citation, active, onClick }: CitationPillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`Source ${citation.marker}: ${citation.documentTitle}, ${formatPages(citation.pageStart, citation.pageEnd)}`}
      title={`${citation.documentTitle} · ${formatPages(citation.pageStart, citation.pageEnd)}`}
      className={`mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded-full px-1 align-middle text-[11px] font-semibold tabular-nums transition-colors ${
        active ? "bg-accent-600 text-white" : "bg-accent-50 text-accent-700 ring-1 ring-accent-200 hover:bg-accent-100"
      }`}
    >
      {citation.marker}
    </button>
  );
}
