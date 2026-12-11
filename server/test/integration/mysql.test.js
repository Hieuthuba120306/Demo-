import { claimIntent, finishIntent } from "../../src/cart.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createTestPool } from "../test-db.js";
import { migrate } from "../../scripts/migrate.js";
import { transaction, insertReturning } from "../../src/db.js";
import { importSnapshot } from "../../scripts/import-postgres.js";
import { transferTables } from "../../scripts/transfer-schema.js";
const pool = createTestPool();
before(() => migrate(pool));
after(() => pool.end());

test("MySQL uses InnoDB, twenty-six application tables and thirty-four real foreign keys", async () => {
  assert.match(
    (await pool.query("SELECT VERSION() AS version")).rows[0].version,
    /^8\.4\./,
  );
  const tables = (
    await pool.query(
      "SELECT table_name AS name,engine AS engine,table_collation AS collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name<>'schema_migrations'",
    )
  ).rows;
  assert.equal(tables.length, 26);
  assert.ok(
    tables.every(
      (table) =>
        table.engine === "InnoDB" && table.collation === "utf8mb4_0900_ai_ci",
    ),
  );
  const foreignKeys = (
    await pool.query(
      "SELECT count(*) AS count FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND referenced_table_name IS NOT NULL",
    )
  ).rows[0].count;
  assert.equal(foreignKeys, 34);
});

test("driver preserves JSON, booleans, safe VND integers and UTC through prepared parameters", async () => {
  const row = (
    await pool.query(
      "SELECT CAST(? AS JSON) AS details,CAST(? AS SIGNED) AS amount,CAST(? AS UNSIGNED) AS is_active,CAST(? AS DATETIME(3)) AS created_at",
      [
        JSON.stringify({ text: "Tiếng Việt", nested: [1, true] }),
        Number.MAX_SAFE_INTEGER,
        1,
        "2026-12-09 03:12:13.123",
      ],
    )
  ).rows[0];
  assert.deepEqual(row.details, { text: "Tiếng Việt", nested: [1, true] });
  assert.equal(row.amount, Number.MAX_SAFE_INTEGER);
  assert.equal(row.is_active, true);
  assert.equal(row.created_at.toISOString(), "2026-12-09T03:12:13.123Z");
  assert.equal(
    (await pool.query("SELECT @@session.time_zone AS zone")).rows[0].zone,
    "+00:00",
  );
  await assert.rejects(
    pool.query("SELECT CAST(? AS UNSIGNED) AS amount", ["9007199254740992"]),
    /Unsafe database integer/,
  );
  assert.equal((await pool.query("SELECT 1 AS alive")).rows[0].alive, 1);
});

test("active payment uniqueness applies to PENDING and PAID, retaining closed payment history", async () => {
  // Roll back fixtures: no financial rows from this test are persisted.
  const rollback = new Error("rollback test fixtures");
  await assert.rejects(
    transaction(pool, async (c) => {
      const user = (
        await insertReturning(c, "users", "email,password_hash,name", "?,?,?", [
          `mysql-${randomUUID()}@example.com`,
          "TEST_ONLY",
          "Kiểm thử",
        ])
      ).rows[0];
      const order = (
        await insertReturning(
          c,
          "orders",
          "user_id,order_code,shipping_address,subtotal,shipping_fee,total,expires_at",
          "?,?,?,100,0,100,DATE_ADD(NOW(3), INTERVAL 30 MINUTE)",
          [user.id, "DH" + randomUUID(), {}],
        )
      ).rows[0];
      const payment = (status) =>
        insertReturning(
          c,
          "payments",
          "order_id,payment_code,amount,status,bank,gateway,account_number,account_name,transfer_content",
          "?,?,100,?,?,?,?,?,?",
          [
            order.id,
            randomUUID(),
            status,
            "TEST",
            "TEST",
            "TEST",
            "TEST",
            "TEST",
          ],
        );
      const active = (await payment("PENDING")).rows[0];
      await assert.rejects(payment("PENDING"), { code: "ER_DUP_ENTRY" });
      await assert.rejects(payment("PAID"), { code: "ER_DUP_ENTRY" });
      await payment("CANCELLED");
      await payment("EXPIRED");
      await c.query("UPDATE payments SET status='CANCELLED' WHERE id=?", [
        active.id,
      ]);
      await payment("PAID");
      await assert.rejects(
        c.query("UPDATE users SET is_active=2 WHERE id=?", [user.id]),
        { code: "ER_CHECK_CONSTRAINT_VIOLATED" },
      );
      throw rollback;
    }),
    (error) => error === rollback,
  );
});

test("migration resumes recorded statements, serializes runners and refuses checksum drift", async () => {
  const name = "001_initial.sql";
  const source = await readFile(
    new URL("../../db/migrations/" + name, import.meta.url),
    "utf8",
  );
  const checksum = createHash("sha256").update(source).digest("hex");
  await pool.query(
    "UPDATE schema_migrations SET applied_at=NULL,next_statement=1 WHERE name=?",
    [name],
  );
  await Promise.all([migrate(pool), migrate(pool)]);
  const row = (
    await pool.query("SELECT * FROM schema_migrations WHERE name=?", [name])
  ).rows[0];
  assert.ok(row.applied_at);
  assert.ok(row.next_statement >= 20);
  await pool.query("UPDATE schema_migrations SET checksum=? WHERE name=?", [
    "0".repeat(64),
    name,
  ]);
  try {
    await assert.rejects(migrate(pool), /checksum changed/);
  } finally {
    await pool.query("UPDATE schema_migrations SET checksum=? WHERE name=?", [
      checksum,
      name,
    ]);
  }
});

test("data import rejects incomplete input and refuses a populated destination without deleting data", async () => {
  await assert.rejects(
    importSnapshot(pool, {
      formatVersion: 1,
      source: "postgresql",
      tables: {},
    }),
    /incomplete/,
  );
  const snapshot = {
    formatVersion: 1,
    source: "postgresql",
    tables: Object.fromEntries(transferTables.map((table) => [table, []])),
  };
  const before = (await pool.query("SELECT count(*) AS count FROM products"))
    .rows[0].count;
  await assert.rejects(importSnapshot(pool, snapshot), /not empty/);
  assert.equal(
    (await pool.query("SELECT count(*) AS count FROM products")).rows[0].count,
    before,
  );
});

test("idempotency keys remain case sensitive after moving from PostgreSQL", async () => {
  const rollback = new Error("rollback case fixture");
  await assert.rejects(
    transaction(pool, async (client) => {
      const user = (
        await insertReturning(
          client,
          "users",
          "email,password_hash,name",
          "?,?,?",
          [`case-${randomUUID()}@example.com`, "TEST_ONLY", "Key case"],
        )
      ).rows[0];
      const key = "CaseSensitiveKey123",
        payload = { items: [] };
      assert.equal(
        await claimIntent(client, user.id, "CART_MERGE", key, payload),
        null,
      );
      await finishIntent(client, user.id, "CART_MERGE", key, { done: true });
      assert.ok(await claimIntent(client, user.id, "CART_MERGE", key, payload));
      assert.equal(
        await claimIntent(
          client,
          user.id,
          "CART_MERGE",
          key.toLowerCase(),
          payload,
        ),
        null,
      );
      throw rollback;
    }),
    (error) => error === rollback,
  );
});
