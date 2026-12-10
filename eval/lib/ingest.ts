import { listDocuments, type DocumentInfo } from "./api.js";
import { sleep } from "./cases.js";
import type { ApiClient } from "./http.js";

export type ReadyCheck = (doc: DocumentInfo) => boolean;

export const isReady: ReadyCheck = (doc) => doc.current?.status === "ready" && doc.pending === null;

const POLL_MS = 3000;

function progressLine(docs: DocumentInfo[]): string {
  return docs
    .map((doc) => {
      const v = doc.pending ?? doc.current;
      const state = v ? (v.status === "ready" ? "ready" : `${v.stage ?? v.status} ${v.progress}%`) : "missing";
      return `${doc.title.slice(0, 22)}: ${state}`;
    })
    .join(" | ");
}

export async function waitForDocuments(
  client: ApiClient,
  ids: string[],
  timeoutMs: number,
  ready: ReadyCheck = isReady,
): Promise<{ failed: string[] }> {
  const deadline = Date.now() + timeoutMs;
  let lastLine = "";
  for (;;) {
    const docs = (await listDocuments(client)).filter((d) => ids.includes(d.id));
    const failed = docs.filter((d) => d.pending?.status === "failed" || (!d.pending && d.current?.status === "failed"));
    const line = progressLine(docs);
    if (line !== lastLine) console.log(`  ${line}`);
    lastLine = line;
    if (docs.length === ids.length && docs.every((d) => ready(d) || failed.includes(d))) {
      for (const d of failed) console.warn(`  ingestion failed for ${d.title}: ${(d.pending ?? d.current)?.error ?? "no reason"}`);
      return { failed: failed.map((d) => d.id) };
    }
    if (Date.now() > deadline) throw new Error(`documents not ready after ${Math.round(timeoutMs / 1000)}s: ${line}`);
    await sleep(POLL_MS);
  }
}
