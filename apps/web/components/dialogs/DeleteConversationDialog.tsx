"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { Conversation } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";

type DeleteConversationDialogProps = {
  conversation: Conversation | null;
  onClose: () => void;
  onDeleted: (conversationId: string) => void;
};

export function DeleteConversationDialog({ conversation, onClose, onDeleted }: DeleteConversationDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!conversation) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteConversation(conversation.id);
      onDeleted(conversation.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog
      open={conversation !== null}
      onClose={() => !deleting && onClose()}
      title="Delete conversation?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} disabled={deleting}>
            {deleting && <Spinner />}
            Delete
          </Button>
        </>
      }
    >
      <p>
        <span className="font-medium text-zinc-900">{conversation?.title || "This conversation"}</span> and all of its
        messages will be permanently deleted. Your documents are not affected.
      </p>
      {error && <p className="mt-3 text-red-600">{error}</p>}
    </Dialog>
  );
}
