"use client";

import { useEffect, useRef } from "react";
import type { Citation, Message } from "@/lib/types";
import type { SendFailure } from "@/components/workspace/useChat";
import { AssistantMessage, ErrorCard, type ActiveCitation } from "./AssistantMessage";
import { PendingAnswer } from "./PendingAnswer";

type MessageListProps = {
  messages: Message[];
  sending: string | null;
  failure: SendFailure | null;
  activeCitation: ActiveCitation;
  onCite: (messageId: string, citation: Citation) => void;
  onResend: (content: string) => void;
};

export function MessageList({ messages, sending, failure, activeCitation, onCite, onResend }: MessageListProps) {
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, sending, failure]);

  return (
    <ol className="mx-auto w-full max-w-3xl space-y-6 px-6 py-8">
      {messages.map((message, index) =>
        message.role === "user" ? (
          <UserBubble key={message.id} content={message.content} />
        ) : (
          <li key={message.id}>
            <AssistantMessage
              message={message}
              activeCitation={activeCitation}
              onCite={onCite}
              onRetry={() => {
                const question = precedingQuestion(messages, index);
                if (question) onResend(question);
              }}
            />
          </li>
        ),
      )}
      {sending && (
        <>
          <UserBubble content={sending} />
          <li>
            <PendingAnswer />
          </li>
        </>
      )}
      {failure && (
        <>
          <UserBubble content={failure.content} />
          <li>
            <ErrorCard
              title={failure.aiUnavailable ? "Not answered" : "Couldn't send your question"}
              detail={failure.message}
              onRetry={() => onResend(failure.content)}
            />
          </li>
        </>
      )}
      <li ref={end} aria-hidden />
    </ol>
  );
}

function UserBubble({ content }: { content: string }) {
  return (
    <li className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[15px] leading-6 text-zinc-900">
        {content}
      </p>
    </li>
  );
}

function precedingQuestion(messages: Message[], index: number): string | null {
  for (let i = index - 1; i >= 0; i--) {
    const message = messages[i];
    if (message?.role === "user") return message.content;
  }
  return null;
}
