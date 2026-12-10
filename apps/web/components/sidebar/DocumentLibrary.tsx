"use client";

import { Plus } from "lucide-react";
import { useRef } from "react";
import { ACCEPT_ATTRIBUTE } from "@/lib/documents";
import type { Document } from "@/lib/types";
import type { Upload } from "@/components/workspace/useUploads";
import { IconButton } from "@/components/ui/Button";
import { useFileDrop } from "@/components/ui/useFileDrop";
import { DocumentRow } from "./DocumentRow";
import { SectionHeading } from "./SectionHeading";
import { UploadRow } from "./UploadRow";

type DocumentLibraryProps = {
  documents: Document[] | null;
  error: string | null;
  uploads: Upload[];
  selectedId: string | null;
  onUpload: (files: File[]) => void;
  onNewVersion: (documentId: string, file: File) => void;
  onDismissUpload: (key: number) => void;
  onOpen: (documentId: string) => void;
  onRetry: (documentId: string) => void;
  onDelete: (document: Document) => void;
};

export function DocumentLibrary(props: DocumentLibraryProps) {
  const { documents, error, uploads, selectedId, onUpload } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  const { dragging, dropProps } = useFileDrop(onUpload);
  const empty = documents !== null && documents.length === 0 && uploads.length === 0;

  return (
    <section
      aria-label="Documents"
      {...dropProps}
      className={`relative rounded-xl transition-colors ${dragging ? "bg-accent-50 ring-2 ring-accent-200" : ""}`}
    >
      <SectionHeading
        title="Documents"
        action={
          <IconButton aria-label="Upload documents" onClick={() => fileInput.current?.click()}>
            <Plus className="size-4" />
          </IconButton>
        }
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        onChange={(event) => {
          if (event.target.files) onUpload(Array.from(event.target.files));
          event.target.value = "";
        }}
      />

      {error && <p className="px-2 pb-2 text-xs text-amber-700">{error}</p>}

      {empty ? (
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="mx-1 flex w-[calc(100%-0.5rem)] flex-col items-center rounded-lg border border-dashed border-zinc-300 px-3 py-5 text-center text-xs leading-5 text-zinc-500 hover:border-zinc-400 hover:bg-zinc-50"
        >
          <span className="font-medium text-zinc-700">Drop files here or click to upload</span>
          PDF, DOCX, TXT or Markdown, up to 50 MB
        </button>
      ) : (
        <ul className="space-y-0.5">
          {uploads.map((upload) => (
            <UploadRow key={upload.key} upload={upload} onDismiss={() => props.onDismissUpload(upload.key)} />
          ))}
          {documents?.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              selected={document.id === selectedId}
              onOpen={() => props.onOpen(document.id)}
              onRetry={() => props.onRetry(document.id)}
              onDelete={() => props.onDelete(document)}
              onNewVersion={(file) => props.onNewVersion(document.id, file)}
            />
          ))}
        </ul>
      )}

      {dragging && (
        <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-xs font-medium text-accent-700">
          Drop to upload
        </p>
      )}
    </section>
  );
}
