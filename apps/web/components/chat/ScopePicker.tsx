"use client";

import { Check, ChevronDown, Files } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import type { Document } from "@/lib/types";
import { useDismiss } from "@/components/ui/useDismiss";

type ScopePickerProps = {
  documents: Document[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
};

export function ScopePicker({ documents, value, onChange }: ScopePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const selected = new Set(value ?? []);
  const selectedDocuments = documents.filter((document) => selected.has(document.id));
  const label =
    value === null || selectedDocuments.length === 0
      ? "All documents"
      : selectedDocuments.length === 1
        ? selectedDocuments[0]!.title
        : `${selectedDocuments.length} documents`;

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next.size === 0 ? null : Array.from(next));
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex h-8 max-w-72 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[13px] text-zinc-700 shadow-xs hover:bg-zinc-50"
      >
        <Files aria-hidden className="size-3.5 shrink-0 text-zinc-400" />
        <span className="text-zinc-500">Searching</span>
        <span className="truncate font-medium text-zinc-800">{label}</span>
        <ChevronDown aria-hidden className="size-3.5 shrink-0 text-zinc-400" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-80 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg">
          <div role="listbox" aria-multiselectable aria-label="Documents to search">
            <Option label="All documents" checked={value === null} onSelect={() => onChange(null)} />
            {documents.length > 0 && <div className="my-1 border-t border-zinc-100" />}
            {documents.map((document) => (
              <Option
                key={document.id}
                label={document.title}
                checked={selected.has(document.id)}
                onSelect={() => toggle(document.id)}
              />
            ))}
          </div>
          {documents.length === 0 && (
            <p className="px-2.5 py-2 text-xs text-zinc-500">Documents appear here once they finish processing.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Option({ label, checked, onSelect }: { label: string; checked: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={checked}
      onClick={onSelect}
      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-100"
    >
      <span
        className={`flex size-4 shrink-0 items-center justify-center rounded border ${
          checked ? "border-accent-600 bg-accent-600 text-white" : "border-zinc-300 bg-white"
        }`}
      >
        {checked && <Check aria-hidden className="size-3" />}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}
