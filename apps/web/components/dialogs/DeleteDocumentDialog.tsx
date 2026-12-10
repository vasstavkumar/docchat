"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { plural } from "@/lib/format";
import type { DeleteResult, Document } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";

type DeleteDocumentDialogProps = {
  document: Document | null;
  onClose: () => void;
  onDeleted: (documentId: string) => void;
};

export function DeleteDocumentDialog({ document, onClose, onDeleted }: DeleteDocumentDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeleteResult | null>(null);

  function close() {
    if (deleting) return;
    setResult(null);
    setError(null);
    onClose();
  }

  async function confirm() {
    if (!document) return;
    setDeleting(true);
    setError(null);
    try {
      const { deleted } = await api.deleteDocument(document.id);
      setResult(deleted);
      onDeleted(document.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  if (result) {
    return (
      <Dialog
        open={document !== null}
        onClose={close}
        title="Document deleted"
        footer={
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        }
      >
        <p>
          <span className="font-medium text-zinc-900">{document?.title}</span> is gone. DocChat permanently removed:
        </p>
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          <li>{plural(result.versions, "version")} of the file</li>
          <li>{plural(result.chunks, "indexed passage")}</li>
          <li>{plural(result.redactedMessages, "chat answer")} that quoted it, now redacted</li>
        </ul>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={document !== null}
      onClose={close}
      title={`Delete ${document?.title ?? "document"}?`}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} disabled={deleting}>
            {deleting && <Spinner />}
            Delete permanently
          </Button>
        </>
      }
    >
      <p>This permanently removes, with no way to undo:</p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        <li>the file and all of its versions</li>
        <li>the text, passages and summary extracted from it</li>
        <li>any chat answers built from it (their text is replaced with a removal notice)</li>
      </ul>
      {error && <p className="mt-3 text-red-600">{error}</p>}
    </Dialog>
  );
}
