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
const profile = {
  lastName: "Nguyễn Văn",
  firstName: "Khách",
  phone: "0912345678",
  billingAddress: {
    addressLine: "12 Lê Lợi",
    ward: "Phường Bến Thành",
    province: "Thành phố Hồ Chí Minh",
    country: "VN",
  },
  acceptTerms: true,
};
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
        ...profile,
        email,
        password,
        role: "ADMIN",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await send("/auth/register", "POST", {
        ...profile,
        email,
        password,
        acceptTerms: false,
      })
    ).status,
    422,
  );
  const { billingAddress, ...withoutAddress } = profile;
  assert.equal(
    (
      await send("/auth/register", "POST", {
        ...withoutAddress,
        email,
        password,
      })
    ).status,
    422,
  );
  assert.equal(
    (await pool.query("SELECT 1 FROM users WHERE email=?", [email])).rowCount,
    0,
  );
  const created = await send("/auth/register", "POST", {
    ...profile,
    email: email.toUpperCase(),
    password,
  });
  assert.equal(created.status, 201);
  const user = (await created.json()).data;
  assert.equal(user.role, "CUSTOMER");
  assert.equal(user.passwordHash, undefined);
  assert.equal(user.name, "Nguyễn Văn Khách");
  assert.equal(user.phone, "0912345678");
  const {
    rows: [profileRow],
  } = await pool.query(
    "SELECT first_name,last_name,phone,terms_accepted_at FROM users WHERE id=?",
    [user.id],
  );
  assert.equal(profileRow.first_name, "Khách");
  assert.equal(profileRow.last_name, "Nguyễn Văn");
  assert.ok(profileRow.terms_accepted_at);
  const {
    rows: [billing],
  } = await pool.query(
    "SELECT address_type,recipient_name,phone,address_line,ward,province,country_code FROM addresses WHERE user_id=? AND address_type='BILLING'",
    [user.id],
  );
  assert.deepEqual(
    { ...billing },
    {
      address_type: "BILLING",
      recipient_name: "Nguyễn Văn Khách",
      phone: "0912345678",
      address_line: "12 Lê Lợi",
      ward: "Phường Bến Thành",
      province: "Thành phố Hồ Chí Minh",
      country_code: "VN",
    },
  );
  const shipping = (await pool.query(
    "SELECT address_type,recipient_name,phone,address_line,ward,province,country_code,is_default FROM addresses WHERE user_id=? AND address_type='SHIPPING'",
    [user.id],
  )).rows;
  assert.equal(shipping.length, 1);
  assert.deepEqual(shipping[0], { ...billing, address_type: "SHIPPING", is_default: true });
  assert.equal(
    (await send("/auth/register", "POST", { ...profile, email, password }))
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
  const personal = {
    lastName: "Nguyễn",
    firstName: "An",
    phone: "0987654321",
  };
  const sessionHeaders = { Cookie: cookie, "X-CSRF-Token": csrfToken };
  assert.equal((await send("/auth/profile", "PATCH", personal)).status, 401);
  assert.equal(
    (await send("/auth/profile", "PATCH", personal, { Cookie: cookie })).status,
    403,
  );
  assert.equal(
    (
      await send(
        "/auth/profile",
        "PATCH",
        { ...personal, role: "ADMIN" },
        sessionHeaders,
      )
    ).status,
    422,
  );
  const updated = await send("/auth/profile", "PATCH", personal, sessionHeaders);
  assert.equal(updated.status, 200);
  const { data: updatedUser } = await updated.json();
  assert.equal(updatedUser.name, "Nguyễn An");
  assert.equal(updatedUser.phone, personal.phone);
  assert.equal(updatedUser.role, "CUSTOMER");
  const addresses = await send("/addresses", "GET", undefined, sessionHeaders);
  const { data: savedAddresses } = await addresses.json();
  assert.equal(savedAddresses.length, 2);
  assert.equal(savedAddresses[0].addressType, "SHIPPING");
  assert.equal(savedAddresses[0].isDefault, true);
  assert.equal(savedAddresses[0].phone, profile.phone);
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
