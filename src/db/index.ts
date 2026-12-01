import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleSqlite } from "drizzle-orm/better-sqlite3";
import { Pool } from "pg";
import BetterSqlite3 from "better-sqlite3";
import * as schema from "./schema";
import { config } from "@/lib/config";

export type SqlValue = string | number | bigint | Buffer | null | boolean;
export type DbRow = Record<string, unknown>;

const sqlitePath = config.DATABASE_URL.startsWith("file:")
  ? config.DATABASE_URL.slice(5)
  : config.DATABASE_URL;

let pgPool: Pool | undefined;
let sqlite: BetterSqlite3.Database | undefined;

if (config.DATABASE_DIALECT === "postgresql") {
  pgPool = new Pool({ connectionString: config.DATABASE_URL, max: 10 });
} else {
  mkdirSync(dirname(resolve(sqlitePath)), { recursive: true });
  sqlite = new BetterSqlite3(resolve(sqlitePath));
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("journal_mode = WAL");
}

export const orm = pgPool
  ? drizzlePg(pgPool, { schema })
  : drizzleSqlite(sqlite!);

function pgPlaceholders(statement: string): string {
  let index = 0;
  return statement.replace(/\?/g, () => `$${++index}`);
}

export async function query<T extends DbRow = DbRow>(
  statement: string,
  values: SqlValue[] = []
): Promise<T[]> {
  if (pgPool) {
    const result = await pgPool.query(pgPlaceholders(statement), values);
    return result.rows as T[];
  }
  return sqlite!.prepare(statement).all(...values) as T[];
}

export async function execute(statement: string, values: SqlValue[] = []): Promise<void> {
  if (pgPool) {
    await pgPool.query(pgPlaceholders(statement), values);
  } else {
    sqlite!.prepare(statement).run(...values);
  }
}

export async function executeScript(script: string): Promise<void> {
  if (pgPool) await pgPool.query(script);
  else sqlite!.exec(script);
}

export async function claimJob(jobId: string, now: string): Promise<boolean> {
  if (pgPool) {
    const result = await pgPool.query(
      "UPDATE jobs SET status='processing', locked_at=$1, attempts=attempts+1 WHERE id=$2 AND status='queued' AND run_after <= $1 RETURNING id",
      [now, jobId]
    );
    return result.rowCount === 1;
  }
  const result = sqlite!.prepare(
    "UPDATE jobs SET status='processing', locked_at=?, attempts=attempts+1 WHERE id=? AND status='queued' AND run_after <= ?"
  ).run(now, jobId, now);
  return result.changes === 1;
}

export async function closeDb(): Promise<void> {
  await pgPool?.end();
  sqlite?.close();
}
