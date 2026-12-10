import type { Citation, Document, Message } from "@/lib/types";
import type { SendFailure } from "@/components/workspace/useChat";
import { Spinner } from "@/components/ui/Spinner";
import { AiUnavailableBanner } from "./AiUnavailableBanner";
import type { ActiveCitation } from "./AssistantMessage";
import { NewChatState, NoDocumentsState } from "./ChatEmptyState";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { ScopePicker } from "./ScopePicker";

type ChatViewProps = {
  title: string;
  documents: Document[] | null;
  readyDocuments: Document[];
  scope: string[] | null;
  messages: Message[];
  loading: boolean;
  loadError: string | null;
  sending: string | null;
  failure: SendFailure | null;
  aiUnavailable: boolean;
  activeCitation: ActiveCitation;
  onScopeChange: (scope: string[] | null) => void;
  onSend: (content: string) => void;
  onCite: (messageId: string, citation: Citation) => void;
  onDismissAiBanner: () => void;
  onUpload: (files: File[]) => void;
};

export function ChatView(props: ChatViewProps) {
  const { documents, readyDocuments, messages, loading, sending, failure } = props;
  const noDocuments = documents !== null && documents.length === 0;
  const hasThread = messages.length > 0 || sending !== null || failure !== null;
  const canAsk = readyDocuments.length > 0;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-white">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-zinc-200 px-5">
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900">{props.title}</h1>
        <ScopePicker documents={readyDocuments} value={props.scope} onChange={props.onScopeChange} />
      </header>

      {props.aiUnavailable && (
        <div className="px-6">
          <AiUnavailableBanner onDismiss={props.onDismissAiBanner} />
        </div>
      )}

      {noDocuments ? (
        <NoDocumentsState onUpload={props.onUpload} />
      ) : (
        <>
          <div className="scrollbar-thin flex flex-1 flex-col overflow-y-auto">
            {loading && !hasThread ? (
              <div className="flex flex-1 items-center justify-center text-zinc-400">
                <Spinner className="size-5" />
              </div>
            ) : props.loadError ? (
              <p className="m-auto text-sm text-red-600">{props.loadError}</p>
            ) : hasThread ? (
              <MessageList
                messages={messages}
                sending={sending}
                failure={failure}
                activeCitation={props.activeCitation}
                onCite={props.onCite}
                onResend={props.onSend}
              />
            ) : (
              <NewChatState processing={documents !== null && !canAsk} />
            )}
          </div>
          <Composer
            disabled={!canAsk}
            busy={sending !== null}
            placeholder={canAsk ? "Ask a question about your documents…" : "Waiting for a document to finish processing…"}
            onSend={props.onSend}
          />
        </>
      )}
    </main>
  );
}
