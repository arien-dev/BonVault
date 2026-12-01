import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDb, executeScript } from "./index";

const migration = await readFile(resolve("src/db/migrations/0001_init.sql"), "utf8");
await executeScript(migration);
await closeDb();
console.log("BonVault database is up to date.");
