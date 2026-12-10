import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../../src/config.js";
const base = {
  AUTH_RATE_SECRET: "test-only-rate-secret-at-least-32-characters",
};
test("runtime requires a valid MySQL database URL instead of accepting PostgreSQL", () => {
  assert.throws(() =>
    loadConfig({
      ...base,
      DATABASE_URL: "postgresql://user:pass@localhost/database",
    }),
  );
  assert.throws(() =>
    loadConfig({ ...base, DATABASE_URL: "not-a-database-url" }),
  );
  assert.equal(
    loadConfig({
      ...base,
      DATABASE_URL: "mysql://user:pass@localhost:53306/wonderlab",
    }).databaseUrl,
    "mysql://user:pass@localhost:53306/wonderlab",
  );
});
