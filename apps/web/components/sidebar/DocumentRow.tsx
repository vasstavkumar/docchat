"use client";

import { FileText, MoreHorizontal, Trash2, Upload } from "lucide-react";
import { useRef } from "react";
import { ACCEPT_ATTRIBUTE } from "@/lib/documents";
import type { Document } from "@/lib/types";
import { DocumentStatus } from "@/components/documents/StatusLine";
import { IconButton } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";

type DocumentRowProps = {
  document: Document;
  selected: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onDelete: () => void;
  onNewVersion: (file: File) => void;
};

export function DocumentRow({ document, selected, onOpen, onRetry, onDelete, onNewVersion }: DocumentRowProps) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <li
      className={`group relative rounded-lg px-2 py-2 transition-colors ${selected ? "bg-zinc-100" : "hover:bg-zinc-50"}`}
    >
      <div className="flex items-start gap-2">
        <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-zinc-400" />
        <button
          type="button"
          onClick={onOpen}
          aria-current={selected || undefined}
          className="min-w-0 flex-1 truncate rounded text-left text-[13px] font-medium text-zinc-800"
          title={document.title}
        >
          {document.title}
        </button>
        <Menu
          items={[
            {
              label: "Upload new version",
              icon: <Upload aria-hidden className="size-3.5" />,
              onSelect: () => fileInput.current?.click(),
            },
            { label: "Delete", icon: <Trash2 aria-hidden className="size-3.5" />, danger: true, onSelect: onDelete },
          ]}
          trigger={({ open, toggle }) => (
            <IconButton
              aria-label={`Actions for ${document.title}`}
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={toggle}
              className={`-my-1 size-6 ${open ? "opacity-100" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}
            >
              <MoreHorizontal className="size-4" />
            </IconButton>
          )}
        />
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onNewVersion(file);
            event.target.value = "";
          }}
        />
      </div>
      <div className="mt-1.5 pl-6">
        <DocumentStatus document={document} onRetry={onRetry} />
      </div>
    </li>
  );
}
