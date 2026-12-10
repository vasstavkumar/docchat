import { FileText } from "lucide-react";

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight text-zinc-900">
      <span className="flex size-6 items-center justify-center rounded-md bg-accent-600 text-white">
        <FileText aria-hidden className="size-3.5" />
      </span>
      DocChat
    </span>
  );
}
