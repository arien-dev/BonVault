import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const script = readFileSync(resolve("src/db/migrations/0001_init.sql"), "utf8");
if (process.env.DATABASE_DIALECT === "postgresql") {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(script);
  } finally {
    await pool.end();
  }
} else {
  const imported = await import("better-sqlite3");
  const Database = imported.default;
  const databaseUrl = process.env.DATABASE_URL ?? "./data/bonvault.db";
  const path = databaseUrl.startsWith("file:") ? databaseUrl.slice(5) : databaseUrl;
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new Database(resolve(path));
  try {
    db.pragma("foreign_keys = ON");
    db.exec(script);
  } finally {
    db.close();
  }
}
console.log("BonVault database is up to date.");
