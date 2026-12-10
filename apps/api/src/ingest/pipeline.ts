import pgvector from "pgvector";
import { AiUnavailableError, embed } from "../ai/gemini.js";
import { config } from "../config.js";
import { withUser, type Tx } from "../db.js";
import { RetryLater, enqueue } from "../jobs.js";
import { logger } from "../logger.js";
import { chunkDocument } from "./chunk.js";
import { parseDocument, TooManyPagesError, UnreadableDocumentError } from "./parse.js";
import type { SupportedMime } from "./types.js";

type Job = { user_id: string; payload: Record<string, string> };

class IngestFailure extends Error {}

async function setProgress(uid: string, versionId: string, stage: string, progress: number) {
  await withUser(uid, (tx) =>
    tx.query("UPDATE document_versions SET status = 'processing', stage = $2, progress = $3 WHERE id = $1", [
      versionId,
      stage,
      Math.round(progress),
    ]),
  );
}

async function fail(uid: string, versionId: string, message: string) {
  await withUser(uid, (tx) =>
    tx.query("UPDATE document_versions SET status = 'failed', stage = NULL, error = $2 WHERE id = $1", [versionId, message]),
  );
}

async function claimDailyPages(tx: Tx, uid: string, pages: number) {
  const { rows } = await tx.query<{ pages: number }>(
    `INSERT INTO usage_daily (user_id, day, pages) VALUES ($1, current_date, $2)
     ON CONFLICT (user_id, day) DO UPDATE SET pages = usage_daily.pages + $2
     RETURNING pages`,
    [uid, pages],
  );
  if ((rows[0]?.pages ?? 0) > config.MAX_PAGES_PER_DAY) {
    throw new IngestFailure(`Daily limit of ${config.MAX_PAGES_PER_DAY} pages reached. Try again tomorrow.`);
  }
}

export async function runIngest(job: Job) {
  const uid = job.user_id;
  const { versionId } = job.payload as { versionId: string };

  const source = await withUser(uid, async (tx) => {
    const { rows } = await tx.query<{ data: Buffer; mime: SupportedMime; title: string; document_id: string; status: string }>(
      `SELECT f.data, v.mime, d.title, v.document_id, v.status FROM document_versions v
       JOIN files f ON f.version_id = v.id JOIN documents d ON d.id = v.document_id
       WHERE v.id = $1`,
      [versionId],
    );
    return rows[0];
  });
  if (!source || source.status === "ready" || source.status === "superseded") return;

  try {
    await setProgress(uid, versionId, "Reading pages", 2);
    let lastReport = 0;
    const parsed = await parseDocument(source.data, source.mime, {
      maxPages: config.MAX_PAGES_PER_DOC,
      onProgress: (done, total) => {
        if (Date.now() - lastReport < 750 && done < total) return;
        lastReport = Date.now();
        void setProgress(uid, versionId, `Reading page ${done} of ${total}`, 2 + (done / total) * 38).catch(() => {});
      },
    });
    const readable = parsed.pages.filter((p) => p.hasTextLayer);
    if (readable.length === 0) {
      throw new IngestFailure("No readable text found. This looks like a scanned document; OCR is not supported yet.");
    }
    const chunks = chunkDocument(parsed);
    if (chunks.length === 0) throw new IngestFailure("The document has no text content to index.");

    await withUser(uid, (tx) => claimDailyPages(tx, uid, parsed.pages.length));

    await setProgress(uid, versionId, "Indexing", 40);
    const vectors = await embed(
      chunks.map((c) => ({ text: c.heading ? `${c.heading}\n${c.content}` : c.content, title: source.title })),
      "RETRIEVAL_DOCUMENT",
      (done, total) => setProgress(uid, versionId, `Indexing passage ${done} of ${total}`, 40 + (done / total) * 55),
    );

    const promoted = await withUser(uid, async (tx) => {
      const lock = await tx.query<{ version: number }>(
        "SELECT version FROM document_versions WHERE id = $1 FOR UPDATE",
        [versionId],
      );
      if (!lock.rows[0]) return false;
      await tx.query("DELETE FROM pages WHERE version_id = $1", [versionId]);
      await tx.query("DELETE FROM chunks WHERE version_id = $1", [versionId]);

      for (let i = 0; i < parsed.pages.length; i += 200) {
        const slice = parsed.pages.slice(i, i + 200);
        await tx.query(
          `INSERT INTO pages (version_id, user_id, page_number, text)
           SELECT $1, $2, * FROM unnest($3::int[], $4::text[])`,
          [versionId, uid, slice.map((p) => p.number), slice.map((p) => p.text)],
        );
      }
      for (let i = 0; i < chunks.length; i += 100) {
        const slice = chunks.slice(i, i + 100);
        await tx.query(
          `INSERT INTO chunks (version_id, document_id, user_id, ordinal, page_start, page_end, heading, kind, content, embedding)
           SELECT $1, $2, $3, o, ps, pe, h, k, c, e::vector
           FROM unnest($4::int[], $5::int[], $6::int[], $7::text[], $8::text[], $9::text[], $10::text[]) AS t(o, ps, pe, h, k, c, e)`,
          [
            versionId,
            source.document_id,
            uid,
            slice.map((c) => c.ordinal),
            slice.map((c) => c.pageStart),
            slice.map((c) => c.pageEnd),
            slice.map((c) => c.heading),
            slice.map((c) => c.kind),
            slice.map((c) => c.content),
            slice.map((_, j) => pgvector.toSql(vectors[i + j]!)),
          ],
        );
      }
      return promote(tx, source.document_id, versionId, lock.rows[0].version, {
        pageCount: parsed.pages.length,
        unreadable: parsed.pages.filter((p) => !p.hasTextLayer).map((p) => p.number),
      });
    });
    if (promoted) {
      await withUser(uid, (tx) => enqueue(tx, "overview", uid, { versionId, documentId: source.document_id }));
    }
    logger.info("ingest complete", { versionId, pages: parsed.pages.length, chunks: chunks.length, promoted });
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      await setProgress(uid, versionId, "Waiting for AI capacity", 40).catch(() => {});
      throw new RetryLater(90_000, err.message);
    }
    const message =
      err instanceof IngestFailure || err instanceof TooManyPagesError || err instanceof UnreadableDocumentError
        ? err.message
        : "Processing failed unexpectedly. Try again or upload a different file.";
    if (!(err instanceof IngestFailure || err instanceof TooManyPagesError || err instanceof UnreadableDocumentError)) {
      logger.error("ingest error", { versionId, name: err instanceof Error ? err.name : "unknown" });
    }
    await fail(uid, versionId, message);
  }
}

/**
 * Switches the document to this version in one transaction. The previous version's text, chunks and file
 * are deleted here, so an old version can never be retrieved again; only its metadata row remains for history.
 */
async function promote(
  tx: Tx,
  documentId: string,
  versionId: string,
  version: number,
  meta: { pageCount: number; unreadable: number[] },
): Promise<boolean> {
  const current = await tx.query<{ id: string; version: number }>(
    "SELECT id, version FROM document_versions WHERE document_id = $1 AND is_current FOR UPDATE",
    [documentId],
  );
  const existing = current.rows[0];
  const isNewest = !existing || existing.version < version;
  const retired = isNewest ? existing?.id : versionId;

  if (retired) {
    await tx.query(
      `UPDATE document_versions SET is_current = false, status = 'superseded', stage = NULL, superseded_at = now()
       WHERE id = $1`,
      [retired],
    );
    await tx.query("DELETE FROM chunks WHERE version_id = $1", [retired]);
    await tx.query("DELETE FROM pages WHERE version_id = $1", [retired]);
    await tx.query("DELETE FROM files WHERE version_id = $1", [retired]);
    await tx.query("DELETE FROM overviews WHERE version_id = $1", [retired]);
  }
  if (!isNewest) return false;

  await tx.query(
    `UPDATE document_versions SET is_current = true, status = 'ready', stage = NULL, progress = 100, error = NULL,
       ready_at = now(), page_count = $2, unreadable_pages = $3 WHERE id = $1`,
    [versionId, meta.pageCount, meta.unreadable],
  );
  await tx.query("UPDATE documents SET updated_at = now() WHERE id = $1", [documentId]);
  return true;
}
