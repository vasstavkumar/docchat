import { CloudOff, X } from "lucide-react";
import { IconButton } from "@/components/ui/Button";

export function AiUnavailableBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-4 flex w-full max-w-3xl items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <CloudOff aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700" />
      <div className="min-w-0 flex-1 text-sm leading-6 text-amber-900">
        <p className="font-medium">The free AI quota is used up for now</p>
        <p className="text-amber-800">
          Your documents and conversations are safe. Questions will work again once the quota resets, so please try
          again later.
        </p>
      </div>
      <IconButton aria-label="Dismiss" onClick={onDismiss} className="text-amber-700 hover:bg-amber-100">
        <X className="size-4" />
      </IconButton>
    </div>
  );
}
