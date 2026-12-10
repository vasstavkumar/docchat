import { AlertCircle, X } from "lucide-react";
import type { Upload } from "@/components/workspace/useUploads";
import { ProgressBar } from "@/components/documents/StatusLine";
import { IconButton } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";

export function UploadRow({ upload, onDismiss }: { upload: Upload; onDismiss: () => void }) {
  return (
    <li className="rounded-lg px-2 py-2">
      <div className="flex items-center gap-2">
        {upload.error ? (
          <AlertCircle aria-hidden className="size-4 shrink-0 text-red-500" />
        ) : (
          <Spinner className="size-4 shrink-0 text-zinc-400" />
        )}
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-800">{upload.name}</span>
        {upload.error && (
          <IconButton aria-label="Dismiss" onClick={onDismiss} className="-my-1 size-6">
            <X className="size-3.5" />
          </IconButton>
        )}
      </div>
      <div className="mt-1.5 pl-6">
        {upload.error ? (
          <p className="text-xs text-red-600">{upload.error}</p>
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs text-zinc-500">Uploading… {Math.round(upload.progress * 100)}%</p>
            <ProgressBar value={upload.progress * 100} />
          </div>
        )}
      </div>
    </li>
  );
}
