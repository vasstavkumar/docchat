import { MessageCircleQuestion } from "lucide-react";
import { formatPages } from "@/lib/format";
import type { OverviewCitation, Overview } from "@/lib/types";

type OverviewSectionProps = {
  overview: Overview;
  onCite: (citation: OverviewCitation) => void;
  onAsk: (question: string) => void;
};

export function OverviewSection({ overview, onCite, onAsk }: OverviewSectionProps) {
  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">Summary</h3>
          {overview.docType && (
            <span className="rounded-md bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-700">
              {overview.docType}
            </span>
          )}
        </div>
        <ul className="mt-2.5 space-y-2">
          {overview.summary.map((sentence, index) => (
            <li key={index} className="text-[13px] leading-6 text-zinc-700">
              {sentence.text}
              {sentence.citations.map((citation) => (
                <OverviewCitationChip
                  key={`${citation.marker}-${citation.pageStart}`}
                  citation={citation}
                  onClick={() => onCite(citation)}
                />
              ))}
            </li>
          ))}
        </ul>
      </section>

      {overview.topics.length > 0 && (
        <section>
          <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">Topics</h3>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {overview.topics.map((topic) => (
              <li key={topic} className="rounded-md border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600">
                {topic}
              </li>
            ))}
          </ul>
        </section>
      )}

      {overview.suggestedQuestions.length > 0 && (
        <section>
          <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">Ask about this document</h3>
          <ul className="mt-2.5 space-y-1.5">
            {overview.suggestedQuestions.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => onAsk(question)}
                  className="flex w-full items-start gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-left text-[13px] leading-5 text-zinc-700 transition-colors hover:border-accent-200 hover:bg-accent-50 hover:text-accent-700"
                >
                  <MessageCircleQuestion aria-hidden className="mt-0.5 size-3.5 shrink-0 text-zinc-400" />
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function OverviewCitationChip({ citation, onClick }: { citation: OverviewCitation; onClick: () => void }) {
  const tooltipId = `overview-cite-${citation.marker}-${citation.pageStart}`;
  return (
    <span className="group relative ml-1 inline-block align-baseline">
      <button
        type="button"
        onClick={onClick}
        aria-describedby={tooltipId}
        className="rounded bg-zinc-100 px-1 py-px text-[11px] font-medium text-zinc-600 tabular-nums hover:bg-accent-50 hover:text-accent-700"
      >
        {formatPages(citation.pageStart, citation.pageEnd)}
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-1.5 w-64 -translate-x-1/2 rounded-lg bg-zinc-900 px-2.5 py-2 text-xs leading-5 text-zinc-100 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        “{citation.quote}”
      </span>
    </span>
  );
}
