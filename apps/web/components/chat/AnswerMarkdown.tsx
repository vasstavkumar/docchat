import { useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import { linkCitationMarkers, markerFromHref } from "@/lib/markers";
import type { Citation } from "@/lib/types";
import { CitationPill } from "./CitationPill";

type AnswerMarkdownProps = {
  content: string;
  citations: Citation[];
  activeMarker: number | null;
  onCite: (citation: Citation) => void;
};

export function AnswerMarkdown({ content, citations, activeMarker, onCite }: AnswerMarkdownProps) {
  const byMarker = useMemo(() => new Map(citations.map((citation) => [citation.marker, citation])), [citations]);
  const source = useMemo(() => linkCitationMarkers(content, new Set(byMarker.keys())), [content, byMarker]);

  const components: Components = {
    a: ({ href, children }) => {
      const marker = markerFromHref(href);
      const citation = marker === null ? undefined : byMarker.get(marker);
      if (citation) {
        return <CitationPill citation={citation} active={activeMarker === marker} onClick={() => onCite(citation)} />;
      }
      return <span className="underline decoration-zinc-300 underline-offset-2">{children}</span>;
    },
  };

  return (
    <div className="prose-answer">
      <Markdown skipHtml disallowedElements={["img"]} components={components}>
        {source}
      </Markdown>
    </div>
  );
}
