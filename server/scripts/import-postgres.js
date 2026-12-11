import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { createPool, transaction } from "../src/db.js";
import { transferTables } from "./transfer-schema.js";
const quote = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error("Invalid transfer identifier");
  return "`" + name + "`";
};
export function normalizeTransferRow(row, columns) {
  return Object.fromEntries(
    columns.map((column) => {
      let value = row[column.column_name];
      if (value === undefined && column.column_name === "is_default")
        value = false;
      if (value === undefined)
        throw new Error(`Missing transfer column ${column.column_name}`);
      if (value !== null) {
        if (column.data_type === "datetime")
          value = new Date(value).toISOString();
        else if (
          column.data_type === "tinyint" &&
          ["is_active", "is_default"].includes(column.column_name)
        )
          value = Boolean(Number(value));
        else if (["bigint", "int"].includes(column.data_type)) {
          value = Number(value);
          if (!Number.isSafeInteger(value))
            throw new Error("Unsafe integer in transfer");
        } else if (column.data_type === "json" && typeof value === "string")
          value = JSON.parse(value);
      }
      return [column.column_name, value];
    }),
  );
}
export async function importSnapshot(pool, snapshot) {
  if (
    snapshot.formatVersion !== 1 ||
    snapshot.source !== "postgresql" ||
    !snapshot.tables ||
    Object.keys(snapshot.tables).length !== transferTables.length ||
    transferTables.some((table) => !Array.isArray(snapshot.tables[table]))
  )
    throw new Error("Unsupported or incomplete PostgreSQL snapshot");
  return transaction(pool, async (client) => {
    // Run only while both application writers are stopped. Refuse merging into any populated database.
    for (const table of transferTables) {
      if (
        (await client.query(`SELECT 1 FROM ${quote(table)} LIMIT 1`)).rowCount
      )
        throw new Error(`Destination is not empty: ${table}; import aborted`);
    }
    const counts = {};
    for (const table of transferTables) {
      const allColumns = (
        await client.query(
          "SELECT column_name AS column_name,data_type AS data_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND generation_expression='' ORDER BY ordinal_position",
          [table],
        )
      ).rows;
      if (!allColumns.length)
        throw new Error(`Missing destination table ${table}`);
      for (const source of snapshot.tables[table]) {
        if (
          Object.keys(source).some(
            (key) => !allColumns.some((column) => column.column_name === key),
          )
        )
          throw new Error(`Unknown column in ${table}`);
        const normalized = normalizeTransferRow(source, allColumns);
        const values = allColumns.map((column) =>
          column.data_type === "datetime" &&
          normalized[column.column_name] !== null
            ? new Date(normalized[column.column_name])
            : normalized[column.column_name],
        );
        await client.query(
          `INSERT INTO ${quote(table)} (${allColumns.map((column) => quote(column.column_name)).join(",")}) VALUES (${allColumns.map(() => "?").join(",")})`,
          values,
        );
      }
      const actual = (await client.query(`SELECT * FROM ${quote(table)}`)).rows;
      const key = (row) =>
        row.id ??
        (table === "cart_items"
          ? `${row.cart_id}/${row.product_id}`
          : row.bucket_key);
      const expected = new Map(
        snapshot.tables[table].map((row) => [
          key(row),
          normalizeTransferRow(row, allColumns),
        ]),
      );
      if (
        actual.length !== expected.size ||
        actual.some(
          (row) =>
            !isDeepStrictEqual(
              normalizeTransferRow(row, allColumns),
              expected.get(key(row)),
            ),
        )
      )
        throw new Error(
          `Transfer verification failed: ${table}; transaction rolled back`,
        );
      counts[table] = actual.length;
    }
    return counts;
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.argv[2]) throw new Error("Provide the private snapshot path");
  const pool = createPool(process.env.DATABASE_URL);
  try {
    const counts = await importSnapshot(
      pool,
      JSON.parse(await readFile(process.argv[2], "utf8")),
    );
    console.log(JSON.stringify({ importedAndVerified: counts }));
  } finally {
    await pool.end();
  }
}
