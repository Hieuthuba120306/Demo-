import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createPool } from "../src/db.js";
import { migrationStatements } from "./migration-statements.js";
export async function migrate(pool) {
  const client = await pool.connect();
  let locked = false;
  try {
    if (pool.dialect === "tidb")
      await client.query("SET GLOBAL tidb_enable_check_constraint = ON");
    locked =
      (
        await client.query(
          "SELECT GET_LOCK('wonderlab:migrate',30) AS acquired",
        )
      ).rows[0].acquired === 1;
    if (!locked) throw new Error("Cannot acquire database migration lock");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(160) PRIMARY KEY, checksum CHAR(64) NOT NULL, next_statement INT NOT NULL DEFAULT 0, applied_at DATETIME(3) NULL) ENGINE=InnoDB",
    );
    const dir = new URL("../db/migrations/", import.meta.url);
    for (const name of (await readdir(dir))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      const source = await readFile(new URL(name, dir), "utf8");
      const checksum = createHash("sha256").update(source).digest("hex");
      const old = (
        await client.query("SELECT * FROM schema_migrations WHERE name=?", [
          name,
        ])
      ).rows[0];
      if (old && old.checksum !== checksum)
        throw new Error(`Migration checksum changed: ${name}`);
      if (old?.applied_at) continue;
      if (!old)
        await client.query(
          "INSERT INTO schema_migrations(name,checksum) VALUES(?,?)",
          [name, checksum],
        );
      const statements = migrationStatements(name, source, pool.dialect);
      for (
        let index = old?.next_statement ?? 0;
        index < statements.length;
        index++
      ) {
        await client.query(statements[index]);
        await client.query(
          "UPDATE schema_migrations SET next_statement=? WHERE name=?",
          [index + 1, name],
        );
      }
      await client.query(
        "UPDATE schema_migrations SET applied_at=NOW(3) WHERE name=?",
        [name],
      );
    }
  } finally {
    if (locked) await client.query("SELECT RELEASE_LOCK('wonderlab:migrate')");
    client.release();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await migrate(pool);
    console.log("Migrations applied.");
  } finally {
    await pool.end();
  }
}
