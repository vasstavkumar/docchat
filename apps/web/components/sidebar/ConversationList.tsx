import { MessageSquare, Trash2 } from "lucide-react";
import type { Conversation } from "@/lib/types";
import { IconButton } from "@/components/ui/Button";
import { SectionHeading } from "./SectionHeading";

type ConversationListProps = {
  conversations: Conversation[] | null;
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete: (conversation: Conversation) => void;
};

export function ConversationList({ conversations, activeId, onSelect, onDelete }: ConversationListProps) {
  return (
    <section aria-label="Conversations">
      <SectionHeading title="Conversations" />
      {conversations?.length === 0 && (
        <p className="px-2 py-1 text-xs leading-5 text-zinc-500">No conversations yet. Ask a question to start one.</p>
      )}
      <ul className="space-y-0.5">
        {conversations?.map((conversation) => {
          const active = conversation.id === activeId;
          return (
            <li
              key={conversation.id}
              className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 ${active ? "bg-zinc-100" : "hover:bg-zinc-50"}`}
            >
              <MessageSquare aria-hidden className="size-3.5 shrink-0 text-zinc-400" />
              <button
                type="button"
                onClick={() => onSelect(conversation.id)}
                aria-current={active || undefined}
                title={conversation.title}
                className={`min-w-0 flex-1 truncate rounded text-left text-[13px] ${active ? "font-medium text-zinc-900" : "text-zinc-700"}`}
              >
                {conversation.title || "Untitled conversation"}
              </button>
              <IconButton
                aria-label={`Delete conversation ${conversation.title}`}
                onClick={() => onDelete(conversation)}
                className="-my-1 size-6 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </IconButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
