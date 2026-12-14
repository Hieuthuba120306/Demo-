import mysql from "mysql2/promise";
import { databaseSettings } from "../src/database-config.js";
import { createPool } from "../src/db.js";
import { migrate } from "./migrate.js";
import { seed } from "./seed.js";

// This is an explicit operator command. Never run schema changes in an HTTP request/build.
try {
  const { dialect, options } = databaseSettings();
  if (dialect !== "tidb" || !options.ssl)
    throw new Error("Cloud setup requires TiDB with verified TLS");
  const connection = await mysql.createConnection({ ...options, database: undefined });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${options.database}\``);
  } finally {
    await connection.end();
  }
  const pool = createPool();
  try {
    await migrate(pool);
    await seed(pool);
    const { rows: [row] } = await pool.query("SELECT COUNT(*) AS count FROM products");
    console.log(`TiDB schema ready; ${row.count} catalogue products available. Existing products and stock preserved.`);
  } finally {
    await pool.end();
  }
} catch (error) {
  // Avoid exposing connection credentials from driver errors.
  console.error("TiDB setup failed:", error.code || error.name);
  process.exitCode = 1;
}
