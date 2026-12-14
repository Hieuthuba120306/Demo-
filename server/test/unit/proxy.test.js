import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";

test("rate limits use the direct client by default and the nearest forwarded address behind Caddy", async () => {
  const env = {
    AUTH_RATE_SECRET: "test-only-proxy-secret-at-least-32-characters",
    DATABASE_URL: "mysql://test:test@localhost/wonderlab_test",
  };
  for (const hops of ["0", "1"]) {
    const keys = [];
    const client = {
      async query(sql, values = []) {
        if (sql.includes("INSERT INTO auth_rate_limits")) keys.push(values[0]);
        return { rows: [{ attempts: 1 }], rowCount: 1 };
      },
      release() {},
    };
    const pool = { connect: async () => client };
    const config = loadConfig({ ...env, TRUST_PROXY_HOPS: hops });
    const server = createApp(pool, config).listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/v1/auth/me`,
        { headers: { "X-Forwarded-For": "198.51.100.99, 203.0.113.10" } },
      );
      assert.equal(response.status, 401);
      await response.arrayBuffer();
      const identity = hops === "1" ? "203.0.113.10" : "127.0.0.1";
      const expected = createHmac("sha256", config.authRateSecret)
        .update("api:" + identity)
        .digest("hex");
      assert.deepEqual(keys, [expected]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
  for (const value of ["-1", "2", "true"]) {
    assert.throws(() => loadConfig({ ...env, TRUST_PROXY_HOPS: value }));
  }
});
