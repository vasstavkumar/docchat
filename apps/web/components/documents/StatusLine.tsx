import { AlertCircle, RotateCw } from "lucide-react";
import { isInFlight, stageLabel } from "@/lib/documents";
import { plural } from "@/lib/format";
import type { Document, Version } from "@/lib/types";

export function ProgressBar({ value }: { value: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className="h-1 w-full overflow-hidden rounded-full bg-zinc-200"
    >
      <div className="h-full rounded-full bg-accent-500 transition-[width] duration-500" style={{ width: `${clamped}%` }} />
    </div>
  );
}

function InFlight({ version, note }: { version: Version; note?: string }) {
  return (
    <div className="space-y-1.5">
      {note && <p className="text-xs leading-5 text-zinc-700">{note}</p>}
      <p className="flex items-center justify-between gap-2 text-xs text-zinc-500">
        <span className="truncate">{stageLabel(version)}</span>
        <span className="tabular-nums">{Math.round(version.progress)}%</span>
      </p>
      <ProgressBar value={version.progress} />
    </div>
  );
}

function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-1.5 text-xs text-red-600">
      <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1 rounded font-medium text-zinc-700 hover:text-zinc-900"
      >
        <RotateCw aria-hidden className="size-3" />
        Retry
      </button>
    </div>
  );
}

export function DocumentStatus({ document, onRetry }: { document: Document; onRetry: () => void }) {
  const { current, pending } = document;

  if (!current || current.status !== "ready") {
    const version = current ?? pending;
    if (!version) return null;
    if (version.status === "failed") {
      return <Failed message={version.error ?? "Processing failed."} onRetry={onRetry} />;
    }
    return <InFlight version={version} />;
  }

  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs text-zinc-500">
        {current.version > 1 && <VersionBadge version={current.version} />}
        {current.pageCount !== null && <span>{plural(current.pageCount, "page")}</span>}
      </p>
      {pending && isInFlight(pending) && (
        <InFlight
          version={pending}
          note={`v${pending.version} processing — answers still come from v${current.version}`}
        />
      )}
      {pending?.status === "failed" && (
        <Failed message={`v${pending.version} failed: ${pending.error ?? "processing error"}`} onRetry={onRetry} />
      )}
    </div>
  );
}

export function VersionBadge({ version }: { version: number }) {
  return (
    <span className="rounded bg-zinc-100 px-1.5 py-px text-[11px] font-medium text-zinc-600 tabular-nums">v{version}</span>
  );
}
