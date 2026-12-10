import { createHash } from "node:crypto";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireUser, userId } from "./auth.js";
import { config } from "./config.js";
import { withUser, type Tx } from "./db.js";
import { HttpError, notFound } from "./errors.js";
import { detectMime, UnsupportedFileError } from "./ingest/parse.js";
import { enqueue } from "./jobs.js";

type VersionRow = {
  id: string;
  document_id: string;
  version: number;
  filename: string;
  size_bytes: number;
  status: string;
  stage: string | null;
  progress: number;
  error: string | null;
  page_count: number | null;
  unreadable_pages: number[];
  is_current: boolean;
  created_at: Date;
  ready_at: Date | null;
  superseded_at: Date | null;
};

const VERSION_COLUMNS = `id, document_id, version, filename, size_bytes, status, stage, progress, error,
  page_count, unreadable_pages, is_current, created_at, ready_at, superseded_at`;

function serializeVersion(v: VersionRow) {
  return {
    id: v.id,
    version: v.version,
    filename: v.filename,
    sizeBytes: v.size_bytes,
    status: v.status,
    stage: v.stage,
    progress: v.progress,
    error: v.error,
    pageCount: v.page_count,
    unreadablePages: v.unreadable_pages,
    createdAt: v.created_at,
    readyAt: v.ready_at,
    supersededAt: v.superseded_at,
  };
}

export async function loadDocuments(tx: Tx, uid: string, documentId?: string) {
  const docs = await tx.query<{ id: string; title: string; created_at: Date; updated_at: Date }>(
    `SELECT id, title, created_at, updated_at FROM documents
     WHERE user_id = $1 AND ($2::uuid IS NULL OR id = $2) ORDER BY updated_at DESC`,
    [uid, documentId ?? null],
  );
  if (docs.rows.length === 0) return [];
  const versions = await tx.query<VersionRow>(
    `SELECT ${VERSION_COLUMNS} FROM document_versions
     WHERE user_id = $1 AND document_id = ANY($2) ORDER BY version DESC`,
    [uid, docs.rows.map((d) => d.id)],
  );
  return docs.rows.map((d) => {
    const mine = versions.rows.filter((v) => v.document_id === d.id);
    const current = mine.find((v) => v.is_current) ?? null;
    const pending =
      mine.find((v) => !v.is_current && v.status !== "superseded" && (!current || v.version > current.version)) ?? null;
    return {
      id: d.id,
      title: d.title,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      current: current && serializeVersion(current),
      pending: pending && serializeVersion(pending),
      history: mine.filter((v) => v.status === "superseded").map(serializeVersion),
    };
  });
}

async function loadDocument(tx: Tx, uid: string, documentId: string) {
  const [doc] = await loadDocuments(tx, uid, documentId);
  if (!doc) throw notFound("Document not found");
  return doc;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
});

const uploadFields = z.object({
  documentId: z.string().uuid().optional(),
  asNew: z.enum(["true", "false"]).optional(),
});

function titleFrom(filename: string) {
  const base = path.basename(filename).replace(/\.[^.]+$/, "");
  return base.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim() || "Untitled";
}

export const documentsRouter = Router();
documentsRouter.use(requireUser);

documentsRouter.get("/documents", async (req, res) => {
  const uid = userId(req);
  const documents = await withUser(uid, (tx) => loadDocuments(tx, uid));
  res.json({ documents });
});

documentsRouter.post("/documents", upload.single("file"), async (req, res) => {
  const uid = userId(req);
  const file = req.file;
  if (!file) throw new HttpError(400, "invalid_input", "Attach a file");
  const fields = uploadFields.parse(req.body ?? {});
  const filename = Buffer.from(file.originalname, "latin1").toString("utf8").slice(0, 255);

  let mime: string;
  try {
    mime = await detectMime(file.buffer, filename);
  } catch (err) {
    if (err instanceof UnsupportedFileError) throw new HttpError(415, "upload_rejected", err.message);
    throw err;
  }
  const sha256 = createHash("sha256").update(file.buffer).digest("hex");

  const result = await withUser(uid, async (tx) => {
    let documentId = fields.documentId;
    if (documentId) {
      const exists = await tx.query("SELECT 1 FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE", [documentId, uid]);
      if (exists.rowCount === 0) throw notFound("Document not found");
    } else if (fields.asNew !== "true") {
      const dup = await tx.query<{ document_id: string }>(
        `SELECT document_id FROM document_versions
         WHERE user_id = $1 AND lower(filename) = lower($2) AND status <> 'superseded'
         ORDER BY created_at DESC LIMIT 1`,
        [uid, filename],
      );
      if (dup.rows[0]) return { duplicateOf: dup.rows[0].document_id };
    }
    if (!documentId) {
      const created = await tx.query<{ id: string }>(
        "INSERT INTO documents (user_id, title) VALUES ($1, $2) RETURNING id",
        [uid, titleFrom(filename)],
      );
      documentId = created.rows[0]!.id;
    }
    const inFlight = await tx.query<{ id: string }>(
      `SELECT id FROM document_versions WHERE document_id = $1 AND status IN ('queued', 'processing', 'failed') AND NOT is_current`,
      [documentId],
    );
    if (inFlight.rows.length) {
      await tx.query("DELETE FROM document_versions WHERE id = ANY($1)", [inFlight.rows.map((r) => r.id)]);
    }
    const version = await tx.query<{ id: string }>(
      `INSERT INTO document_versions (document_id, user_id, version, filename, mime, size_bytes, sha256)
       VALUES ($1, $2, (SELECT coalesce(max(version), 0) + 1 FROM document_versions WHERE document_id = $1), $3, $4, $5, $6)
       RETURNING id`,
      [documentId, uid, filename, mime, file.size, sha256],
    );
    const versionId = version.rows[0]!.id;
    await tx.query("INSERT INTO files (version_id, user_id, data) VALUES ($1, $2, $3)", [versionId, uid, file.buffer]);
    await tx.query("UPDATE documents SET updated_at = now() WHERE id = $1", [documentId]);
    await enqueue(tx, "ingest", uid, { versionId, documentId });
    return { document: await loadDocument(tx, uid, documentId) };
  });

  if ("duplicateOf" in result) {
    res.status(409).json({
      error: { code: "duplicate_name", message: `You already have a document named “${filename}”` },
      documentId: result.duplicateOf,
    });
    return;
  }
  res.status(202).json(result);
});

documentsRouter.get("/documents/:id", async (req, res) => {
  const uid = userId(req);
  const payload = await withUser(uid, async (tx) => {
    const document = await loadDocument(tx, uid, req.params.id as string);
    const overview = document.current
      ? (
          await tx.query(
            `SELECT doc_type, summary, topics, suggested_questions, instruction_like_text
             FROM overviews WHERE version_id = $1`,
            [document.current.id],
          )
        ).rows[0]
      : undefined;
    return {
      document,
      overview: overview
        ? {
            docType: overview.doc_type,
            summary: overview.summary,
            topics: overview.topics,
            suggestedQuestions: overview.suggested_questions,
            instructionLikeText: overview.instruction_like_text,
          }
        : null,
    };
  });
  res.json(payload);
});

documentsRouter.get("/documents/:id/pages/:n", async (req, res) => {
  const uid = userId(req);
  const n = z.coerce.number().int().positive().parse(req.params.n);
  const row = await withUser(uid, async (tx) => {
    const { rows } = await tx.query<{ text: string; version_id: string }>(
      `SELECT p.text, p.version_id FROM pages p
       JOIN document_versions v ON v.id = p.version_id
       WHERE v.document_id = $1 AND v.user_id = $2 AND v.is_current AND p.page_number = $3`,
      [req.params.id, uid, n],
    );
    return rows[0];
  });
  if (!row) throw notFound("Page not found");
  res.json({ page: { number: n, text: row.text }, versionId: row.version_id });
});

documentsRouter.get("/documents/:id/file", async (req, res) => {
  const uid = userId(req);
  const row = await withUser(uid, async (tx) => {
    const { rows } = await tx.query<{ data: Buffer; mime: string; filename: string }>(
      `SELECT f.data, v.mime, v.filename FROM files f
       JOIN document_versions v ON v.id = f.version_id
       WHERE v.document_id = $1 AND v.user_id = $2 AND v.is_current`,
      [req.params.id, uid],
    );
    return rows[0];
  });
  if (!row) throw notFound("File not found");
  const inline = row.mime === "application/pdf" || row.mime.startsWith("text/");
  res.setHeader("Content-Type", row.mime.startsWith("text/") ? `${row.mime}; charset=utf-8` : row.mime);
  res.setHeader(
    "Content-Disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.filename)}`,
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Security-Policy", "sandbox");
  res.send(row.data);
});

documentsRouter.post("/documents/:id/retry", async (req, res) => {
  const uid = userId(req);
  const document = await withUser(uid, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `UPDATE document_versions SET status = 'queued', stage = NULL, progress = 0, error = NULL
       WHERE document_id = $1 AND user_id = $2 AND status = 'failed' RETURNING id`,
      [req.params.id, uid],
    );
    if (!rows[0]) throw notFound("Nothing to retry");
    await enqueue(tx, "ingest", uid, { versionId: rows[0].id, documentId: req.params.id as string });
    return loadDocument(tx, uid, req.params.id as string);
  });
  res.status(202).json({ document });
});

/**
 * Hard delete. Answers that quoted this document are redacted too, because their text was derived from it.
 */
documentsRouter.delete("/documents/:id", async (req, res) => {
  const uid = userId(req);
  const documentId = req.params.id as string;
  const deleted = await withUser(uid, async (tx) => {
    const doc = await tx.query("SELECT 1 FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE", [documentId, uid]);
    if (doc.rowCount === 0) throw notFound("Document not found");
    const redacted = await tx.query(
      `UPDATE messages SET status = 'redacted', content = ''
       WHERE user_id = $2 AND id IN (SELECT message_id FROM citations WHERE document_id = $1)
       RETURNING id`,
      [documentId, uid],
    );
    if (redacted.rowCount) {
      await tx.query("DELETE FROM citations WHERE message_id = ANY($1)", [redacted.rows.map((r) => r.id)]);
    }
    const counts = await tx.query<{ versions: number; chunks: number }>(
      `SELECT (SELECT count(*)::int FROM document_versions WHERE document_id = $1) AS versions,
              (SELECT count(*)::int FROM chunks WHERE document_id = $1) AS chunks`,
      [documentId],
    );
    await tx.query("DELETE FROM jobs WHERE user_id = $1 AND payload->>'documentId' = $2", [uid, documentId]);
    await tx.query("DELETE FROM documents WHERE id = $1", [documentId]);
    return { ...counts.rows[0]!, redactedMessages: redacted.rowCount ?? 0 };
  });
  res.json({ deleted });
});
