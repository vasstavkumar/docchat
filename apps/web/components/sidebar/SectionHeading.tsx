import type { ReactNode } from "react";

export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between px-2">
      <h2 className="text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</h2>
      {action}
    </div>
  );
}
