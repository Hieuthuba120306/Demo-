import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import nodemailer from "nodemailer";
import { authRoutes } from "../../src/auth.js";
import { verifyPassword } from "../../src/security.js";

test("reset by email requires a single-use code and revokes sessions", async (t) => {
  let message, hash, passwordHash, revoked = false;
  t.mock.method(nodemailer, "createTransport", (options) => {
    assert.equal(options.requireTLS, true);
    return { async sendMail(mail) { message = mail; } };
  });
  const pool = {
    async connect() { return this; },
    release() {},
    async query(sql, args) {
      if (sql.includes("SELECT attempts")) return { rows: [{ attempts: 1 }] };
      if (sql.startsWith("UPDATE users SET reset_hash=")) {
        if (sql.includes("AND reset_hash=?") && args[2] !== hash) return { rowCount: 0 };
        hash = args[0];
        return { rowCount: 1 };
      }
      if (sql.startsWith("SELECT id,reset_hash"))
        return { rows: [{ id: 1, reset_hash: hash }] };
      if (sql.startsWith("UPDATE users SET password_hash")) {
        assert.match(sql, /reset_expires_at>NOW/);
        assert.equal(args[3], hash);
        passwordHash = args[0];
        hash = null;
        return { rowCount: 1 };
      }
      if (sql.startsWith("DELETE FROM sessions")) revoked = true;
    },
  };
  const app = express();
  app.use(express.json(), authRoutes(pool, {
    authRateSecret: "x".repeat(32), smtpHost: "smtp.example.com",
    smtpPort: 587, smtpUser: "user", smtpPass: "pass", smtpFrom: "shop@example.com",
  }));
  app.use((error, req, res, next) => res.status(error.status || 500).end());
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const email = "test@example.com", password = "MyNewPassword123";
  let token;
  const post = async (path, body) => {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/" + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, ...body }),
    });
    if (path === "verify-reset-code" && response.ok)
      token = (await response.json()).data.token;
    else await response.text();
    return response.status;
  };
  assert.equal(await post("forgot-password"), 200);
  assert.equal(message.to, email);
  const code = message.text.match(/\d{8}/)[0];
  assert.match(hash, /^[a-f0-9]{64}$/);
  const wrong = code === "00000000" ? "11111111" : "00000000";
  assert.equal(await post("verify-reset-code", { code: wrong }), 400);
  assert.equal(await post("reset-password", { password, token: "0".repeat(64) }), 400);
  assert.equal(revoked, false);
  assert.equal(await post("verify-reset-code", { code }), 200);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(await post("verify-reset-code", { code }), 400);
  assert.equal(passwordHash, undefined);
  assert.equal(await post("reset-password", { password, token }), 200);
  assert.equal(revoked, true);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await post("reset-password", { password, token }), 400);
});
