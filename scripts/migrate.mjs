import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to run migrations.");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl:
    process.env.DATABASE_SSL === "false"
      ? undefined
      : { rejectUnauthorized: false },
});

try {
  const migration = await readFile(
    resolve("db/migrations/001_shop_orders.sql"),
    "utf8",
  );
  await pool.query(migration);
  console.log("Applied db/migrations/001_shop_orders.sql");
} finally {
  await pool.end();
}
