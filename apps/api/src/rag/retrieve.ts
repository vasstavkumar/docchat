import pgvector from "pgvector";
import type { Tx } from "../db.js";
import type { Passage } from "./verify.js";

export type Retrieved = Passage & { vectorScore: number | null; textRank: number | null; fused: number };
export type Retrieval = { passages: Retrieved[]; passed: boolean; topSimilarity: number };

const RRF_K = 60;
const CANDIDATES = 40;

export const retrievalConfig = {
  topK: Number(process.env.RETRIEVAL_TOP_K ?? 8),
  minSimilarity: Number(process.env.RETRIEVAL_MIN_SIMILARITY ?? 0.55),
  lexicalSlack: 0.07,
};

const STOP = new Set(
  "a an and are as at be by can do does for from has have how i in is it its me my of on or our that the their this to was what when where which who why will with you your".split(" "),
);

export function lexicalQuery(question: string): string | null {
  const terms = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.\-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu) ?? [])]
    .map((t) => t.replace(/[.\-]/g, " ").trim())
    .flatMap((t) => t.split(" "))
    .filter((t) => t.length > 1 && !STOP.has(t))
    .slice(0, 24);
  return terms.length ? terms.map((t) => `'${t}'`).join(" | ") : null;
}

/**
 * Hybrid search over the caller's current, ready versions: pgvector cosine + Postgres full-text,
 * merged with reciprocal rank fusion. RLS already scopes rows to the user; the explicit filter keeps the plan tight.
 */
export async function retrieve(
  tx: Tx,
  userId: string,
  question: string,
  queryVector: number[],
  documentIds: string[] | null,
): Promise<Retrieval> {
  await tx.query("SET LOCAL hnsw.ef_search = 100");
  await tx.query("SET LOCAL hnsw.iterative_scan = relaxed_order").catch(() => {});
  const { rows } = await tx.query(
    `WITH scope AS (
       SELECT v.id FROM document_versions v
       WHERE v.user_id = $1 AND v.is_current AND v.status = 'ready'
         AND ($2::uuid[] IS NULL OR v.document_id = ANY($2))
     ),
     vec AS (
       SELECT c.id, 1 - (c.embedding <=> $3) AS sim,
              row_number() OVER (ORDER BY c.embedding <=> $3) AS r
       FROM chunks c
       WHERE c.user_id = $1 AND c.version_id IN (SELECT id FROM scope) AND c.embedding IS NOT NULL
       ORDER BY c.embedding <=> $3
       LIMIT ${CANDIDATES}
     ),
     lex AS (
       SELECT c.id, ts_rank_cd(c.tsv, q, 32) AS rank,
              row_number() OVER (ORDER BY ts_rank_cd(c.tsv, q, 32) DESC) AS r
       FROM chunks c, to_tsquery('english', coalesce($4, '')) q
       WHERE $4 IS NOT NULL AND c.user_id = $1 AND c.version_id IN (SELECT id FROM scope) AND c.tsv @@ q
       ORDER BY rank DESC
       LIMIT ${CANDIDATES}
     ),
     fused AS (
       SELECT coalesce(vec.id, lex.id) AS id, vec.sim, lex.rank,
              coalesce(1.0 / (${RRF_K} + vec.r), 0) + coalesce(1.0 / (${RRF_K} + lex.r), 0) AS score
       FROM vec FULL OUTER JOIN lex ON vec.id = lex.id
     )
     SELECT c.id AS chunk_id, c.document_id, d.title, c.version_id, v.version,
            c.page_start, c.page_end, c.heading, c.content, f.sim, f.rank, f.score
     FROM fused f
     JOIN chunks c ON c.id = f.id
     JOIN document_versions v ON v.id = c.version_id
     JOIN documents d ON d.id = c.document_id
     ORDER BY f.score DESC
     LIMIT $5`,
    [userId, documentIds, pgvector.toSql(queryVector), lexicalQuery(question), retrievalConfig.topK],
  );

  const passages: Retrieved[] = rows.map((r, i) => ({
    key: `P${i + 1}`,
    chunkId: r.chunk_id,
    documentId: r.document_id,
    documentTitle: r.title,
    versionId: r.version_id,
    version: r.version,
    pageStart: r.page_start,
    pageEnd: r.page_end,
    content: r.heading ? `[${r.heading}]\n${r.content}` : r.content,
    vectorScore: r.sim === null ? null : Number(r.sim),
    textRank: r.rank === null ? null : Number(r.rank),
    fused: Number(r.score),
  }));

  const topSimilarity = Math.max(0, ...passages.map((p) => p.vectorScore ?? 0));
  const hasLexical = passages.some((p) => (p.textRank ?? 0) > 0);
  const passed =
    passages.length > 0 &&
    (topSimilarity >= retrievalConfig.minSimilarity ||
      (hasLexical && topSimilarity >= retrievalConfig.minSimilarity - retrievalConfig.lexicalSlack));
  return { passages, passed, topSimilarity };
}
