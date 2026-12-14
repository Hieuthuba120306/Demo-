import { test } from "node:test";
import assert from "node:assert/strict";
import { databaseSettings, resolveDatabaseUrl } from "../../src/database-config.js";
import { createPool } from "../../src/db.js";
import { attachDatabasePool } from "@vercel/functions";

test("TiDB credentials are URL encoded and remote connections always verify TLS", () => {
  const env = {
    TIDB_HOST: "gateway01.ap-southeast-1.prod.aws.tidbcloud.com",
    TIDB_USER: "test.root", TIDB_PASSWORD: "a:@/#?% $password", TIDB_DATABASE: "wonderlab",
    VERCEL: "1",
  };
  const url = new URL(resolveDatabaseUrl(env));
  assert.equal(decodeURIComponent(url.password), env.TIDB_PASSWORD);
  const { options, dialect } = databaseSettings(undefined, env);
  assert.equal(dialect, "tidb");
  assert.equal(options.password, env.TIDB_PASSWORD);
  assert.equal(options.port, 4000);
  assert.equal(options.connectionLimit, 3);
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.throws(() => databaseSettings(undefined, { ...env, DATABASE_SSL: "false" }), /TLS/);
  assert.equal(databaseSettings("mysql://root@localhost/wonderlab", {}).options.ssl, undefined);
  assert.throws(() => databaseSettings("mysql://root@localhost/invalid-name", {}), /database URL/);
});

test("Vercel accepts the mysql2 pool lifecycle adapter without opening a database connection", async () => {
  const pool = createPool("mysql://root@localhost/wonderlab");
  try {
    assert.equal(pool.driverPool.config.idleTimeout, 5000);
    assert.doesNotThrow(() => attachDatabasePool(pool.driverPool));
  } finally {
    await pool.end();
  }
});
