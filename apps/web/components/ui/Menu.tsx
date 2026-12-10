"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useDismiss } from "./useDismiss";

type MenuItem = { label: string; onSelect: () => void; danger?: boolean; icon?: ReactNode };

type MenuProps = {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  placement?: "below" | "above";
  header?: ReactNode;
};

export function Menu({ trigger, items, align = "right", placement = "below", header }: MenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const position = `${align === "right" ? "right-0" : "left-0"} ${placement === "below" ? "top-full mt-1" : "bottom-full mb-1"}`;

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((value) => !value) })}
      {open && (
        <div
          role="menu"
          className={`absolute z-30 min-w-48 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg ${position}`}
        >
          {header}
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${
                item.danger ? "text-red-600 hover:bg-red-50" : "text-zinc-700 hover:bg-zinc-100"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
