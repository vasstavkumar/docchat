import { ChevronsUpDown, LogOut, UserX } from "lucide-react";
import type { User } from "@/lib/types";
import { Menu } from "@/components/ui/Menu";

type AccountMenuProps = { user: User; onSignOut: () => void; onDeleteAccount: () => void };

export function AccountMenu({ user, onSignOut, onDeleteAccount }: AccountMenuProps) {
  return (
    <Menu
      align="left"
      placement="above"
      header={<p className="truncate px-2.5 pb-1.5 pt-1 text-xs text-zinc-500">{user.email}</p>}
      items={[
        { label: "Sign out", icon: <LogOut aria-hidden className="size-3.5" />, onSelect: onSignOut },
        { label: "Delete account", icon: <UserX aria-hidden className="size-3.5" />, danger: true, onSelect: onDeleteAccount },
      ]}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold uppercase text-zinc-700">
            {user.email.charAt(0)}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-700">{user.email}</span>
          <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-zinc-400" />
        </button>
      )}
    />
  );
}
