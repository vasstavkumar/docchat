"use client";

import { useCallback, useRef, useState } from "react";
import { api, ApiError, errorMessage, isAiUnavailable } from "@/lib/api";
import type { Conversation, Message } from "@/lib/types";

export type SendFailure = { content: string; message: string; aiUnavailable: boolean };

type UseChatOptions = {
  onConversationSaved: (conversation: Conversation) => void;
};

export function useChat({ onConversationSaved }: UseChatOptions) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [failure, setFailure] = useState<SendFailure | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const activeId = useRef<string | null>(null);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const { messages: loaded } = await api.listMessages(id);
      if (activeId.current === id) setMessages(loaded);
    } catch (error) {
      if (activeId.current === id) setLoadError(errorMessage(error));
    } finally {
      if (activeId.current === id) setLoading(false);
    }
  }, []);

  const select = useCallback(
    (id: string | null) => {
      activeId.current = id;
      setConversationId(id);
      setMessages([]);
      setSending(null);
      setFailure(null);
      setLoadError(null);
      setLoading(false);
      if (id) void load(id);
    },
    [load],
  );

  const reload = useCallback(() => {
    if (activeId.current) void load(activeId.current);
  }, [load]);

  const serverRecordedFailure = useCallback(async (id: string, question: string) => {
    try {
      const { messages: loaded } = await api.listMessages(id);
      const last = loaded.at(-1);
      const asked = loaded.at(-2);
      if (last?.role !== "assistant" || last.status !== "error" || asked?.content !== question) return false;
      if (activeId.current === id) setMessages(loaded);
      return true;
    } catch {
      return false;
    }
  }, []);

  const refreshConversation = useCallback(
    (id: string) =>
      api.listConversations().then(
        ({ conversations }) => {
          const saved = conversations.find((conversation) => conversation.id === id);
          if (saved) onConversationSaved(saved);
        },
        () => {},
      ),
    [onConversationSaved],
  );

  const send = useCallback(
    async (content: string, scope: string[] | null) => {
      const question = content.trim();
      if (!question || sending) return;
      setSending(question);
      setFailure(null);

      let id = activeId.current;
      try {
        if (!id) {
          const { conversation } = await api.createConversation(scope);
          id = conversation.id;
          activeId.current = id;
          setConversationId(id);
          onConversationSaved(conversation);
        }
        const target = id;
        const { userMessage, assistantMessage } = await api.sendMessage(target, question);
        if (activeId.current !== target) return;
        setMessages((current) => [...current, userMessage, assistantMessage]);
        setAiUnavailable(false);
      } catch (error) {
        if (activeId.current !== id) return;
        const unavailable = isAiUnavailable(error);
        if (unavailable) setAiUnavailable(true);
        if (id && (await serverRecordedFailure(id, question))) return;
        setFailure({ content: question, message: friendlySendError(error), aiUnavailable: unavailable });
      } finally {
        if (activeId.current === id) setSending(null);
        if (id) void refreshConversation(id);
      }
    },
    [onConversationSaved, refreshConversation, sending, serverRecordedFailure],
  );

  return {
    conversationId,
    messages,
    loading,
    loadError,
    sending,
    failure,
    aiUnavailable,
    dismissAiBanner: () => setAiUnavailable(false),
    select,
    reload,
    send,
  };
}

function friendlySendError(error: unknown): string {
  if (error instanceof ApiError && error.code === "rate_limited") {
    return "You're asking questions faster than DocChat allows. Wait a moment, then try again.";
  }
  if (isAiUnavailable(error)) return "DocChat couldn't reach its AI service, so this question wasn't answered.";
  return errorMessage(error);
}
