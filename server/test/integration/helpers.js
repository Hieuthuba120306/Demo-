import { insertReturning } from "../../src/db.js";
import { once } from "node:events";
import { createTestPool } from "../test-db.js";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { migrate } from "../../scripts/migrate.js";
import { seed } from "../../scripts/seed.js";
import { hashPassword } from "../../src/security.js";
export async function setup(overrides = {}, options = {}) {
  if (!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test"))
    throw new Error("Dedicated *_test DB required");
  const pool = createTestPool();
  await migrate(pool);
  await seed(pool);
  await pool.query("TRUNCATE auth_rate_limits");
  const config = { ...loadConfig(process.env), ...overrides };
  const server = createApp(pool, config, options).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(
    path,
    method = "GET",
    body,
    session,
    extraHeaders = {},
  ) {
    const response = await fetch(base + "/api/v1" + path, {
      method,
      headers: {
        Origin: config.appOrigin,
        "Content-Type": "application/json",
        ...(session
          ? { Cookie: session.cookie, "X-CSRF-Token": session.csrfToken }
          : {}),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: response.status,
      body: response.status === 204 ? null : await response.json(),
      response,
    };
  }
  async function user(role = "CUSTOMER") {
    const email = `test-${crypto.randomUUID()}@example.com`,
      password = "wonderlab password test";
    const {
      rows: [u],
    } = await insertReturning(
      pool,
      "users",
      "email,password_hash,name,role",
      "?,?,?,?",
      [email, await hashPassword(password), "Khách kiểm thử", role],
      "id",
    );
    const login = await request("/auth/login", "POST", { email, password });
    if (login.status !== 200)
      throw new Error("Test login failed: " + JSON.stringify(login.body));
    return {
      id: u.id,
      cookie: login.response.headers.get("set-cookie").split(";")[0],
      csrfToken: login.body.data.csrfToken,
    };
  }
  return {
    pool,
    config,
    base,
    request,
    user,
    close: async () => {
      await new Promise((r) => server.close(r));
      await pool.end();
    },
  };
}
