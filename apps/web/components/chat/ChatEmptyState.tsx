"use client";

import { FileUp, MessageSquareText } from "lucide-react";
import { useRef } from "react";
import { ACCEPT_ATTRIBUTE } from "@/lib/documents";
import { Button } from "@/components/ui/Button";
import { useFileDrop } from "@/components/ui/useFileDrop";

export function NoDocumentsState({ onUpload }: { onUpload: (files: File[]) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const { dragging, dropProps } = useFileDrop(onUpload);

  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div
        {...dropProps}
        className={`flex w-full max-w-lg flex-col items-center rounded-2xl border-2 border-dashed px-8 py-12 text-center transition-colors ${
          dragging ? "border-accent-500 bg-accent-50" : "border-zinc-200"
        }`}
      >
        <span className="flex size-11 items-center justify-center rounded-xl bg-accent-50 text-accent-600">
          <FileUp aria-hidden className="size-5" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-zinc-900">Upload your first document</h2>
        <p className="mt-1.5 max-w-sm text-sm leading-6 text-zinc-500">
          Upload a contract, policy, manual or report, then ask questions about it. Every answer links to the exact
          passage it came from.
        </p>
        <Button variant="primary" className="mt-6" onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <p className="mt-3 text-xs text-zinc-400">or drag them here · PDF, DOCX, TXT, Markdown · up to 50 MB</p>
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
      </div>
    </div>
  );
}

export function NewChatState({ processing }: { processing: boolean }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-md text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500">
          <MessageSquareText aria-hidden className="size-5" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-zinc-900">
          {processing ? "Your documents are being processed" : "Ask anything about your documents"}
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-zinc-500">
          {processing
            ? "You can ask questions as soon as the first document is ready. Larger files take a few minutes."
            : "Each sentence in an answer is checked against your documents and linked to its source. If the answer isn't there, DocChat will say so instead of guessing."}
        </p>
      </div>
    </div>
  );
}
