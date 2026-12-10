import type { Tx } from "./db.js";
import { pool } from "./db.js";
import { logger } from "./logger.js";

export type JobKind = "ingest" | "overview";
type Job = { id: string; kind: JobKind; user_id: string; payload: Record<string, string>; attempts: number };
type Handler = (job: Job) => Promise<void>;

export class RetryLater extends Error {
  constructor(public delayMs: number, message: string) {
    super(message);
  }
}

const MAX_ATTEMPTS = 5;
const STALE_AFTER = "10 minutes";

export async function enqueue(tx: Tx, kind: JobKind, userId: string, payload: Record<string, string>, delayMs = 0) {
  await tx.query(
    "INSERT INTO jobs (kind, user_id, payload, run_after) VALUES ($1, $2, $3, now() + $4 * interval '1 millisecond')",
    [kind, userId, payload, delayMs],
  );
}

async function claim(): Promise<Job | null> {
  const { rows } = await pool.query<Job>(
    `UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
     WHERE id = (
       SELECT id FROM jobs
       WHERE (status = 'queued' AND run_after <= now())
          OR (status = 'running' AND locked_at < now() - interval '${STALE_AFTER}')
       ORDER BY run_after, id
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id, kind, user_id, payload, attempts`,
  );
  return rows[0] ?? null;
}

async function finish(job: Job, err?: unknown) {
  if (!err) {
    await pool.query("DELETE FROM jobs WHERE id = $1", [job.id]);
    return;
  }
  const message = err instanceof Error ? err.message.slice(0, 300) : "unknown";
  const retry = err instanceof RetryLater && job.attempts < MAX_ATTEMPTS;
  await pool.query(
    `UPDATE jobs SET status = $2, locked_at = NULL, last_error = $3,
       run_after = now() + $4 * interval '1 millisecond' WHERE id = $1`,
    [job.id, retry ? "queued" : "failed", message, retry ? (err as RetryLater).delayMs : 0],
  );
}

export function startWorker(handlers: Record<JobKind, Handler>, concurrency = 2) {
  let stopped = false;
  const loop = async (slot: number) => {
    while (!stopped) {
      let job: Job | null = null;
      try {
        job = await claim();
      } catch (err) {
        logger.error("job claim failed", { slot, message: err instanceof Error ? err.message : "unknown" });
      }
      if (!job) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      const started = Date.now();
      try {
        await handlers[job.kind](job);
        await finish(job);
        logger.info("job done", { id: job.id, kind: job.kind, ms: Date.now() - started });
      } catch (err) {
        logger.warn("job failed", { id: job.id, kind: job.kind, attempt: job.attempts, retry: err instanceof RetryLater });
        await finish(job, err).catch(() => {});
      }
    }
  };
  for (let i = 0; i < concurrency; i++) void loop(i);
  return () => {
    stopped = true;
  };
}
