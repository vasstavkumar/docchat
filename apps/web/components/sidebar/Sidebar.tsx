import { SquarePen } from "lucide-react";
import type { ComponentProps } from "react";
import type { User } from "@/lib/types";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { AccountMenu } from "./AccountMenu";
import { ConversationList } from "./ConversationList";
import { DocumentLibrary } from "./DocumentLibrary";

type SidebarProps = {
  user: User;
  library: ComponentProps<typeof DocumentLibrary>;
  conversations: ComponentProps<typeof ConversationList>;
  onNewChat: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
};

export function Sidebar({ user, library, conversations, onNewChat, onSignOut, onDeleteAccount }: SidebarProps) {
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/60">
      <div className="flex h-14 items-center justify-between px-4">
        <Logo />
      </div>
      <div className="px-3 pb-2">
        <Button size="sm" className="w-full justify-start" onClick={onNewChat}>
          <SquarePen aria-hidden className="size-3.5" />
          New chat
        </Button>
      </div>
      <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-2 py-2">
        <DocumentLibrary {...library} />
        <ConversationList {...conversations} />
      </div>
      <div className="border-t border-zinc-200 p-2">
        <AccountMenu user={user} onSignOut={onSignOut} onDeleteAccount={onDeleteAccount} />
      </div>
    </aside>
  );
}
