"use client";

import { ArrowLeft, ExternalLink, History, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { formatPages } from "@/lib/format";
import type { Citation, Page } from "@/lib/types";
import { IconButton } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { HighlightedPages } from "./HighlightedPages";

const MAX_PAGES = 5;

type PageState =
  | { kind: "loading" }
  | { kind: "loaded"; pages: Page[] }
  | { kind: "newer-version" }
  | { kind: "deleted" }
  | { kind: "error"; message: string };

type CitationPanelProps = { citation: Citation; onClose: () => void; onBack?: () => void };

export function CitationPanel({ citation, onClose, onBack }: CitationPanelProps) {
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [superseded, setSuperseded] = useState(citation.superseded);

  useEffect(() => {
    let cancelled = false;
    setSuperseded(citation.superseded);
    if (citation.superseded) {
      setState({ kind: "newer-version" });
      return;
    }
    setState({ kind: "loading" });
    const last = Math.min(citation.pageEnd, citation.pageStart + MAX_PAGES - 1);
    const numbers = Array.from({ length: last - citation.pageStart + 1 }, (_, i) => citation.pageStart + i);

    Promise.all(numbers.map((n) => api.getPage(citation.documentId, n)))
      .then((results) => {
        if (cancelled) return;
        if (results.some((result) => result.versionId !== citation.versionId)) {
          setSuperseded(true);
          setState({ kind: "newer-version" });
          return;
        }
        setState({ kind: "loaded", pages: results.map((result) => result.page) });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) setState({ kind: "deleted" });
        else setState({ kind: "error", message: "Couldn't load the page text. Try again in a moment." });
      });

    return () => {
      cancelled = true;
    };
  }, [citation]);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 px-4">
        {onBack && (
          <IconButton aria-label="Back to document" onClick={onBack}>
            <ArrowLeft className="size-4" />
          </IconButton>
        )}
        <h2 className="flex-1 text-sm font-medium text-zinc-900">Source {citation.marker}</h2>
        <IconButton aria-label="Close source" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-5">
        <p className="text-sm font-semibold leading-5 text-zinc-900">{citation.documentTitle}</p>
        <p className="mt-1 text-xs text-zinc-500">
          v{citation.version} · {formatPages(citation.pageStart, citation.pageEnd)}
        </p>
        {superseded && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
            <History aria-hidden className="size-3.5" />
            From v{citation.version} — this document has a newer version
          </p>
        )}

        <blockquote className="mt-4 border-l-2 border-amber-300 pl-3 text-[13px] italic leading-6 text-zinc-700">
          “{citation.quote}”
        </blockquote>

        {state.kind !== "deleted" && (
          <a
            href={api.fileUrl(citation.documentId)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-600 hover:text-accent-700"
          >
            {superseded ? "Open current file" : "Open original file"}
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
        )}

        <div className="mt-6 border-t border-zinc-100 pt-5">
          {state.kind === "loading" && (
            <div className="flex justify-center py-8 text-zinc-400">
              <Spinner className="size-5" />
            </div>
          )}
          {state.kind === "loaded" && <HighlightedPages pages={state.pages} quote={citation.quote} />}
          {state.kind === "newer-version" && (
            <p className="text-xs leading-5 text-zinc-500">
              The text of v{citation.version} was removed when the newer version replaced it, so only the quoted passage
              is kept here.
            </p>
          )}
          {state.kind === "deleted" && (
            <p className="text-xs leading-5 text-zinc-500">This document is no longer in your library.</p>
          )}
          {state.kind === "error" && <p className="text-xs text-red-600">{state.message}</p>}
        </div>
      </div>
    </>
  );
}
