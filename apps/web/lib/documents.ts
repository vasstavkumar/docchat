import type { Document, Version } from "./types";

export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(",");
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export function rejectReason(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return `${file.name} isn't supported. Upload a PDF, DOCX, TXT or Markdown file.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} is larger than 50 MB.`;
  if (file.size === 0) return `${file.name} is empty.`;
  return null;
}

export function isInFlight(version: Version | null): boolean {
  return version?.status === "queued" || version?.status === "processing";
}

export function isReady(document: Document): boolean {
  return document.current?.status === "ready";
}

export function hasPendingWork(document: Document): boolean {
  return isInFlight(document.current) || isInFlight(document.pending);
}

export function stageLabel(version: Version): string {
  if (version.status === "queued") return "Queued";
  const stage = version.stage?.trim();
  if (!stage) return "Processing";
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}
