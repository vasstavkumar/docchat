import pg from "pg";
import pgvector from "pgvector/pg";
import { config } from "./config.js";

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  ssl: /sslmode=require/.test(config.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
});

pool.on("connect", (client) => {
  void pgvector.registerTypes(client);
});

export type Tx = pg.PoolClient;

async function transaction<T>(fn: (tx: Tx) => Promise<T>, userId?: string): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (userId) await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Runs fn in a transaction scoped to one tenant; RLS hides every other user's rows. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return transaction(fn, userId);
}

/** For tables outside RLS only: users, sessions, jobs. */
export function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return transaction(fn);
}

export async function assertSafeRole(): Promise<void> {
  const { rows } = await pool.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user",
  );
  const role = rows[0];
  if (!role || role.rolsuper || role.rolbypassrls) {
    throw new Error("DATABASE_URL must use a role without SUPERUSER/BYPASSRLS, otherwise row-level security is skipped");
  }
}
