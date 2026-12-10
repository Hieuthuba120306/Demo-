// One-off cutover utility; the application itself has no PostgreSQL driver.
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { transferTables } from "./transfer-schema.js";
const { values } = parseArgs({
  options: {
    container: { type: "string", default: "wonderlab-db-1" },
    output: { type: "string" },
    database: { type: "string", default: "wonderlab" },
    user: { type: "string", default: "wonderlab" },
  },
});
if (!values.output)
  throw new Error(
    "Use --output /private/path/export.json; contains account/session data.",
  );
const tables = transferTables
  .map(
    (table) =>
      `'${table}',(SELECT coalesce(json_agg(t),'[]'::json) FROM "${table}" t)`,
  )
  .join(",");
const sql = `SELECT json_build_object('formatVersion',1,'source','postgresql','tables',json_build_object(${tables}));`;
// A single SELECT takes a consistent MVCC snapshot across all 20 source tables.
const raw = execFileSync(
  "docker",
  [
    "exec",
    values.container,
    "psql",
    "-X",
    "-U",
    values.user,
    "-d",
    values.database,
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    sql,
  ],
  { maxBuffer: 64 * 1024 * 1024 },
);
const snapshot = JSON.parse(raw.toString("utf8"));
await writeFile(values.output, JSON.stringify(snapshot), {
  mode: 0o600,
  flag: "wx",
});
console.log(
  JSON.stringify({
    exported: Object.fromEntries(
      Object.entries(snapshot.tables).map(([table, rows]) => [
        table,
        rows.length,
      ]),
    ),
  }),
);
