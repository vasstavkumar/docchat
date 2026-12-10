"use client";

import { AlertTriangle, ExternalLink, FileWarning, X } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { isInFlight } from "@/lib/documents";
import { formatPageList, plural } from "@/lib/format";
import type { Citation, Document, OverviewCitation } from "@/lib/types";
import { IconButton } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { OverviewSection } from "./OverviewSection";
import { DocumentStatus } from "./StatusLine";
import { useDocumentDetail } from "./useDocumentDetail";
import { VersionHistory } from "./VersionHistory";

type DocumentDetailProps = {
  document: Document;
  onClose: () => void;
  onAsk: (question: string) => void;
  onCite: (citation: Citation) => void;
  onRetry: () => void;
};

export function DocumentDetail({ document, onClose, onAsk, onCite, onRetry }: DocumentDetailProps) {
  const { overview, loading, error, waitingForOverview } = useDocumentDetail(document);
  const current = document.current?.status === "ready" ? document.current : null;
  const unreadable = current?.unreadablePages ?? [];

  function citeOverview(citation: OverviewCitation) {
    if (!current) return;
    onCite({
      ...citation,
      documentId: document.id,
      documentTitle: document.title,
      versionId: current.id,
      version: current.version,
      superseded: false,
    });
  }

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 px-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900" title={document.title}>
          {document.title}
        </h2>
        <IconButton aria-label="Close document" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>

      <div className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <div className="space-y-3">
          <DocumentStatus document={document} onRetry={onRetry} />
          {current && (
            <a
              href={api.fileUrl(document.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-600 hover:text-accent-700"
            >
              Open original file
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
        </div>

        {overview?.instructionLikeText && (
          <Notice tone="warning" icon={<AlertTriangle aria-hidden className="size-4" />}>
            This document contains text that looks like instructions to an AI. DocChat ignores it, but review the
            source.
          </Notice>
        )}

        {unreadable.length > 0 && (
          <Notice tone="neutral" icon={<FileWarning aria-hidden className="size-4" />}>
            {plural(unreadable.length, "page")} had no readable text (likely scanned images) and can&apos;t be searched:
            page {formatPageList(unreadable)}.
          </Notice>
        )}

        {current ? (
          loading ? (
            <div className="flex justify-center py-6 text-zinc-400">
              <Spinner className="size-5" />
            </div>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : overview ? (
            <OverviewSection overview={overview} onCite={citeOverview} onAsk={onAsk} />
          ) : (
            <p className="flex items-center gap-2 text-[13px] text-zinc-500">
              {waitingForOverview && <Spinner className="size-3.5" />}
              {waitingForOverview ? "Writing a summary of this document…" : "No summary is available for this document."}
            </p>
          )
        ) : (
          <p className="text-[13px] leading-6 text-zinc-500">
            {isInFlight(document.pending ?? document.current)
              ? "A summary, key topics and suggested questions will appear here once processing finishes."
              : "This document couldn't be processed. Retry, or upload a different copy of the file."}
          </p>
        )}

        <section>
          <h3 className="mb-2.5 text-xs font-medium uppercase tracking-wide text-zinc-500">Versions</h3>
          <VersionHistory document={document} />
        </section>
      </div>
    </>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: "warning" | "neutral";
  icon: ReactNode;
  children: ReactNode;
}) {
  const styles = tone === "warning" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-zinc-200 bg-zinc-50 text-zinc-600";
  return (
    <div role={tone === "warning" ? "alert" : undefined} className={`flex gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-5 ${styles}`}>
      <span className="mt-px shrink-0">{icon}</span>
      <p>{children}</p>
    </div>
  );
}
