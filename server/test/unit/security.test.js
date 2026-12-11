import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  verifySePay,
  voucherDiscount,
  validRequestOrigin,
} from "../../src/security.js";
import { createHmac } from "node:crypto";

test("development accepts only loopback aliases on the configured scheme and port", () => {
  const config = { appOrigin: "http://localhost:4180", nodeEnv: "development" };
  for (const origin of ["http://localhost:4180", "http://127.0.0.1:4180", "http://[::1]:4180"])
    assert.equal(validRequestOrigin(origin, config), true, origin);
  for (const origin of [undefined, "null", "invalid", "http://127.0.0.1:4181", "https://localhost:4180", "http://localhost.evil.test:4180", "http://localhost:4180/", "http://192.168.1.1:4180"])
    assert.equal(validRequestOrigin(origin, config), false, String(origin));
  assert.equal(validRequestOrigin("http://127.0.0.1:4180", { ...config, appOrigin: "https://shop.example" }), false);
  for (const nodeEnv of ["test", "production"]) {
    assert.equal(validRequestOrigin(config.appOrigin, { ...config, nodeEnv }), true);
    assert.equal(validRequestOrigin("http://127.0.0.1:4180", { ...config, nodeEnv }), false);
  }
});

test("scrypt uses independent salts and verifies without accepting malformed hashes", async () => {
  const a = await hashPassword("a secure password");
  const b = await hashPassword("a secure password");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("a secure password", a), true);
  assert.equal(await verifyPassword("wrong password", a), false);
  assert.equal(await verifyPassword("a secure password", "bad"), false);
});

test("SePay HMAC signs original bytes with timestamp and rejects tampering/replay", () => {
  const raw = Buffer.from('{ "content": "thanh toán" }');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const cfg = { sepayAuthMode: "hmac", sepayWebhookSecret: "test-secret" };
  const signature =
    "sha256=" +
    createHmac("sha256", cfg.sepayWebhookSecret)
      .update(timestamp + ".")
      .update(raw)
      .digest("hex");
  const headers = {
    "x-sepay-timestamp": timestamp,
    "x-sepay-signature": signature,
  };
  assert.equal(verifySePay(raw, headers, cfg), true);
  assert.equal(verifySePay(Buffer.from("{}"), headers, cfg), false);
  assert.equal(
    verifySePay(raw, { ...headers, "x-sepay-timestamp": "1" }, cfg),
    false,
  );
  assert.equal(verifySePay(raw, {}, cfg), false);
});

test("voucher percentage rounds down, respects cap and never exceeds subtotal", () => {
  assert.equal(
    voucherDiscount(
      {
        discount_type: "PERCENT",
        discount_value: 15,
        max_discount_amount: null,
      },
      101,
    ),
    15,
  );
  assert.equal(
    voucherDiscount(
      { discount_type: "PERCENT", discount_value: 50, max_discount_amount: 20 },
      100,
    ),
    20,
  );
  assert.equal(
    voucherDiscount(
      {
        discount_type: "FIXED",
        discount_value: 999,
        max_discount_amount: null,
      },
      100,
    ),
    100,
  );
});
