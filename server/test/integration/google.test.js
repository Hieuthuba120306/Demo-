import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createTestPool } from "../test-db.js";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { migrate } from "../../scripts/migrate.js";
import { hashPassword } from "../../src/security.js";
import { insertReturning } from "../../src/db.js";

const pool = createTestPool();
const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  APP_ORIGIN: "http://localhost:4180",
  GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "test-secret",
});
// Claims the mocked Google token endpoint returns for the next exchange.
let nextClaims = null,
  tokenRequests = [];
const googleFetch = async (url, init) => {
  tokenRequests.push({ url, body: new URLSearchParams(init.body) });
  const claims = nextClaims;
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return new Response(
    JSON.stringify({
      id_token: `${part({ alg: "RS256" })}.${part(claims)}.signature`,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
};
let server, base;
before(async () => {
  await migrate(pool);
  await pool.query("TRUNCATE auth_rate_limits");
  server = createApp(pool, config, { googleFetch }).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server?.close(r));
  await pool.end();
});

const cookieOf = (response, name) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .find((c) => c.startsWith(name + "=") && c.length > name.length + 1);

async function start(returnTo) {
  const response = await fetch(
    base +
      "/api/v1/auth/google/start" +
      (returnTo ? "?returnTo=" + encodeURIComponent(returnTo) : ""),
    { redirect: "manual" },
  );
  assert.equal(response.status, 303);
  const location = new URL(response.headers.get("location"));
  return { location, flowCookie: cookieOf(response, "wonderlab_google") };
}
function claimsFor(location, overrides = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: config.googleClientId,
    exp: Math.floor(Date.now() / 1000) + 300,
    nonce: location.searchParams.get("nonce"),
    email_verified: true,
    ...overrides,
  };
}
async function callback(query, flowCookie) {
  return fetch(
    base + "/api/v1/auth/google/callback?" + new URLSearchParams(query),
    { redirect: "manual", headers: flowCookie ? { Cookie: flowCookie } : {} },
  );
}

test("Google start redirects to Google with PKCE, state, nonce and a signed flow cookie", async () => {
  const { location, flowCookie } = await start("/checkout.html");
  assert.equal(
    location.origin + location.pathname,
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  assert.equal(location.searchParams.get("client_id"), config.googleClientId);
  assert.equal(
    location.searchParams.get("redirect_uri"),
    "http://localhost:4180/api/v1/auth/google/callback",
  );
  assert.equal(location.searchParams.get("scope"), "openid email profile");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.ok(location.searchParams.get("state"));
  assert.ok(location.searchParams.get("nonce"));
  assert.ok(flowCookie);
});

test("new Google user is created, must complete the profile, then can shop", async () => {
  const sub = "google-" + Date.now(),
    email = `google-${Date.now()}@gmail.com`;
  const { location, flowCookie } = await start("/checkout.html");
  nextClaims = claimsFor(location, {
    sub,
    email,
    given_name: "An",
    family_name: "Nguyễn",
  });
  tokenRequests = [];
  const response = await callback(
    { code: "auth-code", state: location.searchParams.get("state") },
    flowCookie,
  );
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get("location"),
    "/account.html?returnTo=%2Fcheckout.html#complete-profile",
  );
  const sent = tokenRequests[0].body;
  assert.equal(sent.get("code"), "auth-code");
  assert.equal(sent.get("client_secret"), "test-secret");
  assert.ok(sent.get("code_verifier"));
  const session = cookieOf(response, "wonderlab_session");
  assert.ok(session);
  const me = await (
    await fetch(base + "/api/v1/auth/me", { headers: { Cookie: session } })
  ).json();
  assert.equal(me.data.user.email, email);
  assert.equal(me.data.user.firstName, "An");
  assert.equal(me.data.user.profileComplete, false);
  const {
    rows: [user],
  } = await pool.query("SELECT password_hash FROM users WHERE email=?", [
    email,
  ]);
  assert.equal(user.password_hash, null);
  // Password login cannot open a Google-only account.
  assert.equal(
    (
      await fetch(base + "/api/v1/auth/login", {
        method: "POST",
        headers: {
          Origin: config.appOrigin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password: "anything at all 123" }),
      })
    ).status,
    401,
  );
  const profile = {
    lastName: "Nguyễn",
    firstName: "An",
    phone: "0912345678",
    billingAddress: {
      addressLine: "1 Tràng Tiền",
      ward: "Phường Hoàn Kiếm",
      province: "Thành phố Hà Nội",
      country: "VN",
    },
    acceptTerms: true,
  };
  const put = (body) =>
    fetch(base + "/api/v1/auth/profile", {
      method: "PUT",
      headers: {
        Origin: config.appOrigin,
        "Content-Type": "application/json",
        Cookie: session,
        "X-CSRF-Token": me.data.csrfToken,
      },
      body: JSON.stringify(body),
    });
  assert.equal((await put({ ...profile, acceptTerms: false })).status, 422);
  const saved = await put(profile);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).data.profileComplete, true);
  // Saving again updates the same billing address instead of adding another.
  assert.equal((await put(profile)).status, 200);
  const { rows } = await pool.query(
    "SELECT a.address_type FROM addresses a JOIN users u ON u.id=a.user_id WHERE u.email=?",
    [email],
  );
  assert.deepEqual(
    rows.map((r) => r.address_type).sort(),
    ["BILLING", "SHIPPING"],
  );

  // Signing in again with the same Google account goes straight to returnTo.
  const again = await start("/orders.html");
  nextClaims = claimsFor(again.location, { sub, email });
  const second = await callback(
    { code: "code-2", state: again.location.searchParams.get("state") },
    again.flowCookie,
  );
  assert.equal(second.headers.get("location"), "/orders.html");
});

test("Google callback rejects bad state, tampered cookie, wrong nonce, unverified email and cancel", async () => {
  const { location, flowCookie } = await start();
  const state = location.searchParams.get("state");
  const target = async (query, cookie) =>
    (await callback(query, cookie)).headers.get("location");
  assert.equal(
    await target({ code: "c", state: "wrong" }, flowCookie),
    "/account.html?google=expired#login",
  );
  assert.equal(
    await target({ code: "c", state }, flowCookie + "x"),
    "/account.html?google=expired#login",
  );
  assert.equal(
    await target({ code: "c", state }),
    "/account.html?google=expired#login",
  );
  assert.equal(
    await target({ error: "access_denied", state }, flowCookie),
    "/account.html?google=cancelled#login",
  );
  nextClaims = claimsFor(location, {
    sub: "nonce-" + Date.now(),
    email: "x@gmail.com",
    nonce: "other",
  });
  assert.equal(
    await target({ code: "c", state }, flowCookie),
    "/account.html?google=failed#login",
  );
  nextClaims = claimsFor(location, {
    sub: "aud-" + Date.now(),
    email: "x@gmail.com",
    aud: "someone-else",
  });
  assert.equal(
    await target({ code: "c", state }, flowCookie),
    "/account.html?google=failed#login",
  );
  nextClaims = claimsFor(location, {
    sub: "unverified-" + Date.now(),
    email: "x@gmail.com",
    email_verified: false,
  });
  assert.equal(
    await target({ code: "c", state }, flowCookie),
    "/account.html?google=unverified#login",
  );
});

test("existing password accounts link only when Google is authoritative for the email", async () => {
  const stamp = Date.now();
  for (const email of [`link-${stamp}@gmail.com`, `link-${stamp}@example.com`])
    await insertReturning(
      pool,
      "users",
      "email,password_hash,name,phone,first_name,terms_accepted_at",
      "?,?,?,?,?,NOW(3)",
      [
        email,
        await hashPassword("existing password 123"),
        "Khách",
        "0912345678",
        "Khách",
      ],
    );
  const gmail = await start();
  nextClaims = claimsFor(gmail.location, {
    sub: "link-gmail-" + stamp,
    email: `link-${stamp}@gmail.com`,
  });
  const linked = await callback(
    { code: "c", state: gmail.location.searchParams.get("state") },
    gmail.flowCookie,
  );
  assert.equal(linked.headers.get("location"), "/orders.html");
  assert.equal(
    (
      await pool.query(
        "SELECT 1 FROM user_identities i JOIN users u ON u.id=i.user_id WHERE u.email=?",
        [`link-${stamp}@gmail.com`],
      )
    ).rowCount,
    1,
  );
  const other = await start();
  nextClaims = claimsFor(other.location, {
    sub: "link-other-" + stamp,
    email: `link-${stamp}@example.com`,
  });
  const refused = await callback(
    { code: "c", state: other.location.searchParams.get("state") },
    other.flowCookie,
  );
  assert.equal(
    refused.headers.get("location"),
    "/account.html?google=link_required#login",
  );
});

test("Google Admin sign-in opens dashboard without requiring a shopping profile", async () => {
  const email = `admin-google-${crypto.randomUUID()}@gmail.com`;
  const user = (await insertReturning(pool, "users", "email,name,role", "?,?,'ADMIN'", [email, "Admin Google"], "id")).rows[0];
  try {
    const { location, flowCookie } = await start("/orders.html");
    nextClaims = claimsFor(location, { sub: "admin-" + crypto.randomUUID(), email });
    const response = await callback({ code: "admin-code", state: location.searchParams.get("state") }, flowCookie);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/admin.html");
    const session = cookieOf(response, "wonderlab_session");
    assert.ok(session);
    const me = await (await fetch(base + "/api/v1/auth/me", { headers: { Cookie: session } })).json();
    assert.equal(me.data.user.role, "ADMIN");
    assert.equal(me.data.user.profileComplete, false);
  } finally {
    await pool.query("DELETE FROM users WHERE id=?", [user.id]);
  }
});
