import { formatBytes, formatDate } from "@/lib/format";
import type { Document, Version } from "@/lib/types";

function describe(version: Version, isCurrent: boolean): string {
  if (version.status === "superseded") {
    return version.supersededAt ? `Replaced on ${formatDate(version.supersededAt)}` : "Replaced";
  }
  if (version.status === "failed") return "Failed to process";
  if (version.status === "queued" || version.status === "processing") return "Processing";
  return isCurrent ? "Current — answers come from this version" : "Ready";
}

export function VersionHistory({ document }: { document: Document }) {
  const versions = [document.pending, document.current, ...document.history]
    .filter((version): version is Version => version !== null)
    .sort((a, b) => b.version - a.version);

  return (
    <ol className="space-y-2">
      {versions.map((version) => {
        const isCurrent = version.id === document.current?.id;
        return (
          <li key={version.id} className="flex items-start gap-3 text-[13px]">
            <span
              className={`mt-px rounded px-1.5 py-px text-[11px] font-medium tabular-nums ${
                isCurrent ? "bg-accent-50 text-accent-700" : "bg-zinc-100 text-zinc-500"
              }`}
            >
              v{version.version}
            </span>
            <div className="min-w-0 flex-1">
              <p className={isCurrent ? "text-zinc-800" : "text-zinc-500"}>{describe(version, isCurrent)}</p>
              <p className="truncate text-xs text-zinc-400">
                {version.filename} · {formatBytes(version.sizeBytes)} · uploaded {formatDate(version.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
