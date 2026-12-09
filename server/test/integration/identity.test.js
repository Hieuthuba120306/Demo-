import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createTestPool } from "../test-db.js";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { migrate } from "../../scripts/migrate.js";
const pool = createTestPool();
const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  APP_ORIGIN: "http://localhost:4180",
});
let server, base;
before(async () => {
  await migrate(pool);
  await pool.query("TRUNCATE auth_rate_limits");
  server = createApp(pool, config).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server?.close(r));
  await pool.end();
});
const email = `identity-${Date.now()}@example.com`;
const password = "wonderlab test password 123";
const send = (path, method = "GET", body, headers = {}) =>
  fetch(base + "/api/v1" + path, {
    method,
    headers: {
      Origin: config.appOrigin,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
test("identity guards registration, passwords, session ownership, CSRF and logout", async () => {
  assert.equal((await send("/auth/me")).status, 401);
  assert.equal(
    (
      await send("/auth/register", "POST", {
        email,
        password,
        name: "Khách",
        role: "ADMIN",
      })
    ).status,
    422,
  );
  const created = await send("/auth/register", "POST", {
    email: email.toUpperCase(),
    password,
    name: "Khách",
  });
  assert.equal(created.status, 201);
  const user = (await created.json()).data;
  assert.equal(user.role, "CUSTOMER");
  assert.equal(user.passwordHash, undefined);
  assert.equal(
    (await send("/auth/register", "POST", { email, password, name: "Khách" }))
      .status,
    409,
  );
  const wrong = await send("/auth/login", "POST", {
    email,
    password: "wrong password",
  });
  assert.equal(wrong.status, 401);
  const login = await send("/auth/login", "POST", { email, password });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.match(login.headers.get("set-cookie"), /HttpOnly/);
  const {
    data: { csrfToken },
  } = await login.json();
  assert.equal(
    (await send("/auth/me", "GET", undefined, { Cookie: cookie })).status,
    200,
  );
  assert.equal(
    (await send("/admin/orders", "GET", undefined, { Cookie: cookie })).status,
    403,
  );
  assert.equal(
    (await send("/auth/logout", "POST", {}, { Cookie: cookie })).status,
    403,
  );
  assert.equal(
    (
      await send(
        "/auth/logout",
        "POST",
        {},
        {
          Cookie: cookie,
          "X-CSRF-Token": csrfToken,
          Origin: "https://evil.invalid",
        },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await send(
        "/auth/logout",
        "POST",
        {},
        { Cookie: cookie, "X-CSRF-Token": csrfToken },
      )
    ).status,
    204,
  );
  assert.equal(
    (await send("/auth/me", "GET", undefined, { Cookie: cookie })).status,
    401,
  );
  const stored = (
    await pool.query("SELECT password_hash FROM users WHERE id=?", [user.id])
  ).rows[0];
  assert.ok(!stored.password_hash.includes(password));
  assert.equal(
    (
      await pool.query(
        "SELECT count(*) AS count FROM sessions WHERE user_id=?",
        [user.id],
      )
    ).rows[0].count,
    0,
  );
});
test("API error contract and static file allowlist", async () => {
  assert.equal((await fetch(base + "/.env")).status, 404);
  assert.equal((await fetch(base + "/server/src/config.js")).status, 404);
  assert.equal((await fetch(base + "/index.html")).status, 200);
  const invalid = await fetch(base + "/api/v1/auth/login", {
    method: "POST",
    headers: { Origin: config.appOrigin, "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(invalid.status, 400);
  const data = await invalid.json();
  assert.ok(data.error.code);
  assert.ok(data.requestId);
  assert.equal((await send("/ready")).status, 200);
});
test("expired and disabled sessions are rejected; login attempts are rate limited in MySQL", async () => {
  const login = await send("/auth/login", "POST", { email, password });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  await pool.query(
    "UPDATE sessions SET expires_at=DATE_SUB(NOW(3), INTERVAL 1 SECOND) WHERE user_id=(SELECT id FROM users WHERE email=?)",
    [email],
  );
  assert.equal(
    (await send("/auth/me", "GET", undefined, { Cookie: cookie })).status,
    401,
  );
  const next = await send("/auth/login", "POST", { email, password });
  const nextCookie = next.headers.get("set-cookie").split(";")[0];
  await pool.query("UPDATE users SET is_active=false WHERE email=?", [email]);
  assert.equal(
    (await send("/auth/me", "GET", undefined, { Cookie: nextCookie })).status,
    401,
  );
  const unknown = "missing-" + Date.now() + "@example.com";
  for (let i = 0; i < 10; i++)
    assert.equal(
      (await send("/auth/login", "POST", { email: unknown, password: "wrong" }))
        .status,
      401,
    );
  assert.equal(
    (await send("/auth/login", "POST", { email: unknown, password: "wrong" }))
      .status,
    429,
  );
});
