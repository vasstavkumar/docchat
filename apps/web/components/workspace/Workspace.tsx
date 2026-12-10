"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { isReady } from "@/lib/documents";
import type { Citation, Conversation, Document, User } from "@/lib/types";
import { ChatView } from "@/components/chat/ChatView";
import { CitationPanel } from "@/components/citations/CitationPanel";
import { DeleteAccountDialog } from "@/components/dialogs/DeleteAccountDialog";
import { DeleteConversationDialog } from "@/components/dialogs/DeleteConversationDialog";
import { DeleteDocumentDialog } from "@/components/dialogs/DeleteDocumentDialog";
import { DuplicateDialog } from "@/components/dialogs/DuplicateDialog";
import { DocumentDetail } from "@/components/documents/DocumentDetail";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { useChat } from "./useChat";
import { useDocuments } from "./useDocuments";
import { useUploads } from "./useUploads";

type Panel =
  | { kind: "document"; documentId: string }
  | { kind: "citation"; citation: Citation; messageId: string | null; fromDocumentId: string | null }
  | null;

export function Workspace() {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [draftScope, setDraftScope] = useState<string[] | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [deletingDocument, setDeletingDocument] = useState<Document | null>(null);
  const [deletingConversation, setDeletingConversation] = useState<Conversation | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const { documents, error: documentsError, refresh: refreshDocuments } = useDocuments();
  const uploads = useUploads(refreshDocuments);

  const saveConversation = useCallback((conversation: Conversation) => {
    setConversations((current) => [conversation, ...(current ?? []).filter((item) => item.id !== conversation.id)]);
  }, []);
  const chat = useChat({ onConversationSaved: saveConversation });

  useEffect(() => {
    api.me().then(({ user: me }) => setUser(me), () => {});
    api.listConversations().then(({ conversations: list }) => setConversations(list), () => setConversations([]));
  }, []);

  const readyDocuments = useMemo(() => (documents ?? []).filter(isReady), [documents]);
  const activeConversation = conversations?.find((item) => item.id === chat.conversationId) ?? null;
  const scope = chat.conversationId ? (activeConversation?.documentIds ?? null) : draftScope;

  async function changeScope(next: string[] | null) {
    if (!chat.conversationId) {
      setDraftScope(next);
      return;
    }
    try {
      const { conversation } = await api.updateConversation(chat.conversationId, { documentIds: next });
      saveConversation(conversation);
    } catch {
      toast("Couldn't change which documents this chat searches.");
    }
  }

  function startNewChat(nextScope: string[] | null = null) {
    chat.select(null);
    setDraftScope(nextScope);
    setPanel((current) => (current?.kind === "citation" && current.messageId ? null : current));
  }

  function selectConversation(id: string) {
    chat.select(id);
    setPanel((current) => (current?.kind === "citation" && current.messageId ? null : current));
  }

  function askAboutDocument(documentId: string, question: string) {
    startNewChat([documentId]);
    void chat.send(question, [documentId]);
  }

  function onDocumentDeleted(documentId: string) {
    void refreshDocuments();
    chat.reload();
    setDraftScope((current) => current?.filter((id) => id !== documentId) ?? null);
    api.listConversations().then(({ conversations: list }) => setConversations(list), () => {});
    setPanel((current) => {
      if (current?.kind === "document" && current.documentId === documentId) return null;
      if (current?.kind === "citation" && current.citation.documentId === documentId) return null;
      return current;
    });
  }

  async function retryDocument(documentId: string) {
    try {
      await api.retryDocument(documentId);
      await refreshDocuments();
    } catch {
      toast("Couldn't restart processing. Try again in a moment.");
    }
  }

  async function signOut() {
    try {
      await api.logout();
    } finally {
      window.location.assign("/login");
    }
  }

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center text-zinc-400">
        <Spinner className="size-5" />
      </div>
    );
  }

  const panelDocument =
    panel?.kind === "document" ? (documents?.find((document) => document.id === panel.documentId) ?? null) : null;
  const citationOrigin = panel?.kind === "citation" ? panel.fromDocumentId : null;
  const duplicateOf = uploads.duplicate
    ? documents?.find((document) => document.id === uploads.duplicate?.documentId)
    : undefined;

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar
        user={user}
        onNewChat={() => startNewChat()}
        onSignOut={signOut}
        onDeleteAccount={() => setDeletingAccount(true)}
        library={{
          documents,
          error: documentsError,
          uploads: uploads.uploads,
          selectedId: panel?.kind === "document" ? panel.documentId : null,
          onUpload: uploads.uploadFiles,
          onNewVersion: (documentId, file) => uploads.uploadFiles([file], { documentId }),
          onDismissUpload: uploads.dismiss,
          onOpen: (documentId) => setPanel({ kind: "document", documentId }),
          onRetry: retryDocument,
          onDelete: setDeletingDocument,
        }}
        conversations={{
          conversations,
          activeId: chat.conversationId,
          onSelect: selectConversation,
          onDelete: setDeletingConversation,
        }}
      />

      <ChatView
        title={activeConversation?.title || "New chat"}
        documents={documents}
        readyDocuments={readyDocuments}
        scope={scope}
        messages={chat.messages}
        loading={chat.loading}
        loadError={chat.loadError}
        sending={chat.sending}
        failure={chat.failure}
        aiUnavailable={chat.aiUnavailable}
        activeCitation={
          panel?.kind === "citation" && panel.messageId ? { messageId: panel.messageId, citation: panel.citation } : null
        }
        onScopeChange={changeScope}
        onSend={(content) => void chat.send(content, scope)}
        onCite={(messageId, citation) => setPanel({ kind: "citation", citation, messageId, fromDocumentId: null })}
        onDismissAiBanner={chat.dismissAiBanner}
        onUpload={uploads.uploadFiles}
      />

      {panel && (panel.kind === "citation" || panelDocument) && (
        <aside className="flex w-[400px] shrink-0 flex-col border-l border-zinc-200 bg-white">
          {panel.kind === "citation" ? (
            <CitationPanel
              key={`${panel.messageId}:${panel.citation.documentId}:${panel.citation.marker}`}
              citation={panel.citation}
              onClose={() => setPanel(null)}
              onBack={citationOrigin ? () => setPanel({ kind: "document", documentId: citationOrigin }) : undefined}
            />
          ) : (
            panelDocument && (
              <DocumentDetail
                key={panelDocument.id}
                document={panelDocument}
                onClose={() => setPanel(null)}
                onRetry={() => retryDocument(panelDocument.id)}
                onAsk={(question) => askAboutDocument(panelDocument.id, question)}
                onCite={(citation) =>
                  setPanel({ kind: "citation", citation, messageId: null, fromDocumentId: panelDocument.id })
                }
              />
            )
          )}
        </aside>
      )}

      <DuplicateDialog
        filename={uploads.duplicate?.file.name ?? null}
        currentVersion={duplicateOf?.current?.version ?? null}
        onChoose={uploads.resolveDuplicate}
      />
      <DeleteDocumentDialog
        document={deletingDocument}
        onClose={() => setDeletingDocument(null)}
        onDeleted={onDocumentDeleted}
      />
      <DeleteConversationDialog
        conversation={deletingConversation}
        onClose={() => setDeletingConversation(null)}
        onDeleted={(id) => {
          setConversations((current) => current?.filter((item) => item.id !== id) ?? null);
          if (chat.conversationId === id) startNewChat();
        }}
      />
      <DeleteAccountDialog open={deletingAccount} onClose={() => setDeletingAccount(false)} />
    </div>
  );
}
