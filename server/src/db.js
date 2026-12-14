import mysql from "mysql2/promise";
import { randomUUID } from "node:crypto";
import { databaseSettings } from "./database-config.js";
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
      // mysql2 encodes JS numbers as DOUBLE in binary statements, which TiDB
      // rejects for LIMIT. Its text protocol safely escapes the same parameters.
      const prepared = values.length && !(extra.dialect === "tidb" && /\bLIMIT\s+\?/i.test(sql));
      const [result, fields] = await (prepared
        ? connection.execute(sql, values.map(bind))
        : connection.query(sql, values.map(bind)));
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
  const { dialect, options } = databaseSettings(connectionString);
  const raw = mysql.createPool(options);
  const initialized = new WeakSet();
  async function acquire() {
    const connection = await raw.getConnection();
    try {
      // Initialization must finish before a pooled connection serves a query.
      if (!initialized.has(connection.connection)) {
        await connection.query("SET SESSION time_zone = '+00:00'");
        if (dialect === "tidb") {
          await connection.query("SET SESSION tidb_txn_mode = 'pessimistic'");
          await connection.query("SET SESSION tidb_constraint_check_in_place_pessimistic = ON");
        }
        initialized.add(connection.connection);
      }
      return connection;
    } catch (error) {
      connection.release();
      throw error;
    }
  }
  return {
    dialect,
    // Vercel needs release events and the real idle timeout; mysql2's
    // PromisePool does not expose the core pool configuration directly.
    driverPool: {
      config: { idleTimeout: options.idleTimeout },
      on: (event, handler) => raw.on(event, handler),
    },
    async query(sql, values = []) {
      const connection = await acquire();
      try {
        return await wrap(connection, { dialect }).query(sql, values);
      } finally {
        connection.release();
      }
    },
    on: (event, handler) => raw.on(event, handler),
    async connect() {
      const client = await acquire();
      return wrap(client, { dialect, release: () => client.release() });
    },
    end: () => raw.end(),
  };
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
