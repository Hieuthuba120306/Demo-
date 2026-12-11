import mysql from "mysql2/promise";
import { randomUUID } from "node:crypto";
const booleanColumns = new Set([
  "is_active",
  "is_default",
  "category_active",
  "verified",
  "pk",
  "fk",
]);
function bind(value) {
  if (value === undefined) throw new TypeError("Undefined database parameter");
  if (value instanceof Date || Buffer.isBuffer(value) || value === null)
    return value;
  return typeof value === "object" ? JSON.stringify(value) : value;
}
function wrap(connection, extra = {}) {
  return {
    ...extra,
    async query(sql, values = []) {
      const [result, fields] = await (values.length
        ? connection.execute(sql, values.map(bind))
        : connection.query(sql));
      if (Array.isArray(result))
        for (const row of result)
          for (const field of fields) {
            const value = row[field.name];
            if (value === null) continue;
            if (booleanColumns.has(field.name))
              row[field.name] = Boolean(Number(value));
            else if (field.columnType === 8) {
              const number = Number(value);
              if (!Number.isSafeInteger(number))
                throw new RangeError("Unsafe database integer");
              row[field.name] = number;
            }
          }
      return Array.isArray(result)
        ? { rows: result, rowCount: result.length }
        : { rows: [], rowCount: result.affectedRows };
    },
  };
}
export function createPool(connectionString) {
  const url = new URL(connectionString);
  if (url.protocol !== "mysql:" || !/^\/[a-zA-Z0-9_]+$/.test(url.pathname))
    throw new Error("Expected a mysql:// database URL");
  const raw = mysql.createPool({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 10,
    connectTimeout: 5000,
    charset: "utf8mb4_0900_ai_ci",
    timezone: "Z",
    flags: ["FOUND_ROWS"],
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
  raw.on("connection", (connection) =>
    connection.query("SET SESSION time_zone = '+00:00'"),
  );
  return wrap(raw, {
    on: (event, handler) => raw.on(event, handler),
    async connect() {
      const client = await raw.getConnection();
      return wrap(client, { release: () => client.release() });
    },
    end: () => raw.end(),
  });
}
export async function transaction(pool, action) {
  const client = await pool.connect();
  try {
    await client.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await client.query("START TRANSACTION");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
const identifier = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error("Invalid SQL identifier");
  return "`" + name + "`";
};
const atomic = (database, action) =>
  database.connect ? transaction(database, action) : action(database);
// MySQL has no INSERT/UPDATE RETURNING. Hold the same transaction through the write and read.
export async function insertReturning(
  database,
  table,
  columns,
  valuesSql,
  values,
  projection = "*",
) {
  return atomic(database, async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO ${identifier(table)} (id,${columns}) VALUES (?,${valuesSql})`,
      [id, ...values],
    );
    return client.query(
      `SELECT ${projection} FROM ${identifier(table)} WHERE id=?`,
      [id],
    );
  });
}
export async function updateReturning(
  database,
  sql,
  values,
  selectSql,
  selectValues,
) {
  return atomic(database, async (client) => {
    const result = await client.query(sql, values);
    return result.rowCount
      ? client.query(selectSql, selectValues)
      : { rows: [], rowCount: 0 };
  });
}

export async function insertUniqueReturning(...args) {
  try {
    return await insertReturning(...args);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return { rows: [], rowCount: 0 };
    throw error;
  }
}
