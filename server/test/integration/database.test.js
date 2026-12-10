import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTestPool } from "../test-db.js";
import { migrate } from "../../scripts/migrate.js";
import { seed } from "../../scripts/seed.js";
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")
)
  throw new Error(
    "TEST_DATABASE_URL must point to a dedicated *_test database",
  );
const pool = createTestPool();
before(async () => {
  await migrate(pool);
  await seed(pool);
});
after(() => pool.end());
test("migration and seed are repeatable and do not overwrite stock or import fake reviews", async () => {
  const initial = await pool.query("SELECT count(*) AS count FROM products");
  await migrate(pool);
  await seed(pool, 999);
  assert.equal(
    (await pool.query("SELECT count(*) AS count FROM products")).rows[0].count,
    initial.rows[0].count,
  );
  assert.ok(initial.rows[0].count >= 60);
  assert.equal(
    (await pool.query("SELECT count(*) AS count FROM reviews")).rows[0].count,
    0,
  );
  const {
    rows: [p],
  } = await pool.query("SELECT * FROM products LIMIT 1");
  await assert.rejects(
    pool.query("UPDATE products SET stock=-1 WHERE id=?", [p.id]),
    { code: "ER_CHECK_CONSTRAINT_VIOLATED" },
  );
  await assert.rejects(
    pool.query("UPDATE products SET category_id=UUID() WHERE id=?", [p.id]),
    { code: "ER_NO_REFERENCED_ROW_2" },
  );
});
