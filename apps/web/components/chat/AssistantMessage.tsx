import { AlertTriangle, FileText, RotateCw, SearchX, ShieldOff } from "lucide-react";
import { formatPages } from "@/lib/format";
import type { Citation, Message } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { AnswerMarkdown } from "./AnswerMarkdown";

export type ActiveCitation = { messageId: string; citation: Citation } | null;

type AssistantMessageProps = {
  message: Message;
  activeCitation: ActiveCitation;
  onCite: (messageId: string, citation: Citation) => void;
  onRetry: () => void;
};

export function AssistantMessage({ message, activeCitation, onCite, onRetry }: AssistantMessageProps) {
  const activeMarker = activeCitation?.messageId === message.id ? activeCitation.citation.marker : null;
  const cite = (citation: Citation) => onCite(message.id, citation);

  switch (message.status) {
    case "answered":
      return (
        <div>
          <AnswerMarkdown
            content={message.content}
            citations={message.citations}
            activeMarker={activeMarker}
            onCite={cite}
          />
          <Sources citations={message.citations} />
        </div>
      );
    case "not_found":
      return <NotFound message={message} onCite={cite} />;
    case "redacted":
      return (
        <p className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3.5 py-2.5 text-sm italic text-zinc-500">
          <ShieldOff aria-hidden className="size-4 shrink-0" />
          This answer was removed because its source document was deleted.
        </p>
      );
    case "error":
      return (
        <ErrorCard
          title="Something went wrong while answering"
          detail={message.content || "DocChat couldn't finish this answer. Your documents are unaffected."}
          onRetry={onRetry}
        />
      );
  }
}

function Sources({ citations }: { citations: Citation[] }) {
  const sources = new Map<string, Citation>();
  for (const citation of citations) {
    const key = `${citation.documentId}:${citation.version}`;
    if (!sources.has(key)) sources.set(key, citation);
  }
  if (sources.size === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
      <span>Sources:</span>
      {Array.from(sources.values()).map((source) => (
        <span
          key={`${source.documentId}:${source.version}`}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-zinc-600"
        >
          <FileText aria-hidden className="size-3" />
          <span className="max-w-56 truncate">{source.documentTitle}</span>
          <span className="text-zinc-400">v{source.version}</span>
          {source.superseded && <span className="text-amber-700">· source superseded</span>}
        </span>
      ))}
    </div>
  );
}

function NotFound({ message, onCite }: { message: Message; onCite: (citation: Citation) => void }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-zinc-900">
        <SearchX aria-hidden className="size-4 text-zinc-500" />
        I couldn&apos;t find this in your documents
      </p>
      <p className="mt-1 text-sm leading-6 text-zinc-600">
        Rather than guess, DocChat only answers when it can point to the passage that says so.
      </p>

      {message.nearby.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">Closest passages</h3>
          <ul className="mt-2 space-y-2">
            {message.nearby.map((passage) => (
              <li key={`${passage.documentId}:${passage.marker}`}>
                <button
                  type="button"
                  onClick={() => onCite(passage)}
                  className="block w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left hover:border-zinc-300"
                >
                  <span className="text-xs font-medium text-zinc-700">
                    {passage.documentTitle} · {formatPages(passage.pageStart, passage.pageEnd)}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-zinc-600">
                    “{passage.quote}”
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs leading-5 text-zinc-500">
        Try rephrasing, selecting the document you have in mind, or uploading the document that covers this.
      </p>
    </div>
  );
}

export function ErrorCard({ title, detail, onRetry }: { title: string; detail: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-red-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-red-900">{title}</p>
        <p className="mt-0.5 text-sm leading-6 text-red-800/80">{detail}</p>
      </div>
      <Button size="sm" onClick={onRetry}>
        <RotateCw aria-hidden className="size-3.5" />
        Retry
      </Button>
    </div>
  );
}
