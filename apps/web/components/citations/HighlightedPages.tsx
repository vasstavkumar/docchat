"use client";

import { useEffect, useMemo, useRef, type Ref } from "react";
import { findQuote } from "@/lib/highlight";
import type { Page } from "@/lib/types";

type Range = { start: number; end: number };

const SEPARATOR = "\n";

export function HighlightedPages({ pages, quote }: { pages: Page[]; quote: string }) {
  const mark = useRef<HTMLElement>(null);

  const { ranges, found } = useMemo(() => {
    const joined = pages.map((page) => page.text).join(SEPARATOR);
    const match = findQuote(joined, quote);
    let offset = 0;
    const perPage = pages.map((page) => {
      const start = offset;
      offset += page.text.length + SEPARATOR.length;
      if (!match) return null;
      const local = { start: Math.max(match.start, start) - start, end: Math.min(match.end, start + page.text.length) - start };
      return local.start < local.end ? local : null;
    });
    return { ranges: perPage, found: match !== null };
  }, [pages, quote]);

  useEffect(() => {
    mark.current?.scrollIntoView({ block: "center" });
  }, [ranges]);

  const firstHighlighted = ranges.findIndex((range) => range !== null);

  return (
    <div className="space-y-5">
      {!found && (
        <p className="rounded-lg bg-zinc-50 px-3 py-2 text-xs leading-5 text-zinc-500">
          The quoted wording couldn&apos;t be pinpointed in the extracted page text, usually because of table or line
          formatting. The quote above is what the answer relied on.
        </p>
      )}
      {pages.map((page, index) => (
        <section key={page.number}>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">Page {page.number}</h3>
          <PageText text={page.text} range={ranges[index] ?? null} markRef={index === firstHighlighted ? mark : undefined} />
        </section>
      ))}
    </div>
  );
}

function PageText({
  text,
  range,
  markRef,
}: {
  text: string;
  range: Range | null;
  markRef?: Ref<HTMLElement>;
}) {
  const className = "whitespace-pre-wrap break-words font-sans text-[13px] leading-6 text-zinc-600";
  if (!range) return <p className={className}>{text}</p>;
  return (
    <p className={className}>
      {text.slice(0, range.start)}
      <mark ref={markRef} className="rounded-sm bg-amber-100 px-0.5 text-zinc-900 ring-1 ring-amber-200">
        {text.slice(range.start, range.end)}
      </mark>
      {text.slice(range.end)}
    </p>
  );
}
