import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { setup } from "./helpers.js";
import { expireOrders } from "../../src/orders.js";
let ctx, admin, a, b, product, addressA, addressB;
const shippingAddress = {
  recipientName: "Nguyễn An",
  phone: "0901234567",
  addressLine: "12 Đường A",
  ward: "Phường A",
  province: "Hà Nội",
};
before(async () => {
  ctx = await setup({
    sepayEnabled: true,
    sepayAuthMode: "hmac",
    sepayWebhookSecret: "test-webhook-secret",
    sepayBank: "Vietcombank",
    sepayGateway: "Vietcombank",
    sepayAccountNumber: "test-account",
    sepayAccountName: "TEST ONLY",
  });
  a = await ctx.user();
  b = await ctx.user();
  admin = await ctx.user("ADMIN");
  const category = (await ctx.request("/categories")).body.data[0];
  product = (
    await ctx.request(
      "/admin/products",
      "POST",
      {
        slug: "commerce-" + Date.now(),
        name: "Đồ chơi kiểm thử",
        price: 100000,
        stock: 20,
        categoryId: category.id,
        weight: 500,
        length: 20,
        width: 15,
        height: 8,
      },
      admin,
    )
  ).body.data;
  addressA = (await ctx.request("/addresses", "POST", shippingAddress, a)).body
    .data;
  addressB = (await ctx.request("/addresses", "POST", shippingAddress, b)).body
    .data;
});
after(() => ctx.close());
const cart = (user, quantity = 1) =>
  ctx.request("/cart/items/" + product.id, "PUT", { quantity }, user);
const checkout = (user, address, id = randomUUID(), extra = {}) =>
  ctx.request(
    "/orders",
    "POST",
    { addressId: address.id, paymentMethod: "SEPAY", ...extra },
    user,
    { "Idempotency-Key": id },
  );
async function webhook(order, changes = {}, headers) {
  const raw = JSON.stringify({
    id: Math.floor(Math.random() * 1e12),
    gateway: "Vietcombank",
    accountNumber: "test-account",
    code: order.payment.paymentCode,
    content: order.payment.paymentCode,
    transferType: "in",
    transferAmount: order.total,
    ...changes,
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature =
    "sha256=" +
    createHmac("sha256", ctx.config.sepayWebhookSecret)
      .update(timestamp + "." + raw)
      .digest("hex");
  return fetch(ctx.base + "/api/v1/webhooks/sepay", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SePay-Timestamp": timestamp,
      "X-SePay-Signature": signature,
      ...headers,
    },
    body: raw,
  });
}
test("a customer can switch only their own default shipping address", async () => {
  assert.equal(addressA.isDefault, true);
  assert.equal(addressB.isDefault, true);
  const second = (await ctx.request("/addresses", "POST", { ...shippingAddress, addressLine: "99 Đường B" }, a)).body.data;
  assert.equal(second.isDefault, false);
  const setDefault = (address, user) =>
    ctx.request("/addresses/" + address.id + "/default", "PUT", undefined, user);
  assert.equal((await setDefault(addressA, b)).status, 404);
  assert.equal((await setDefault(addressA, a)).status, 204);
  assert.equal((await setDefault(second, a)).status, 204);
  const { body } = await ctx.request("/addresses", "GET", undefined, a);
  assert.deepEqual(body.data.filter((item) => item.isDefault).map((item) => item.id), [second.id]);
  assert.equal((await ctx.request("/addresses/" + second.id, "DELETE", undefined, a)).status, 204);
  const remaining = await ctx.request("/addresses", "GET", undefined, a);
  assert.deepEqual(remaining.body.data.filter((item) => item.isDefault).map((item) => item.id), [addressA.id]);
});
test("cart, address ownership and checkout use DB prices; duplicate attempts create one order", async () => {
  assert.equal(
    (
      await ctx.request(
        "/addresses/" + addressA.id,
        "PATCH",
        { province: "Khác" },
        b,
      )
    ).status,
    404,
  );
  await cart(a, 2);
  assert.equal((await checkout(a, addressB)).status, 404);
  assert.equal(
    (await checkout(a, addressA, randomUUID(), { total: 1 })).status,
    422,
  );
  const key = randomUUID(),
    results = await Promise.all([
      checkout(a, addressA, key),
      checkout(a, addressA, key),
    ]);
  assert.ok(
    results.every((r) => [200, 201].includes(r.status)),
    JSON.stringify(results.map((r) => r.body)),
  );
  const order = results[0].body.data;
  assert.equal(order.id, results[1].body.data.id);
  assert.equal(order.subtotal, 200000);
  assert.equal(order.total, 230000);
  assert.equal(
    (await ctx.request("/cart", "GET", undefined, a)).body.data.items.length,
    0,
  );
  assert.equal(
    (await ctx.request("/orders/" + order.id, "GET", undefined, b)).status,
    404,
  );
  assert.equal(
    (await checkout(a, addressA, key, { voucherCode: "OTHER" })).status,
    409,
  );
  assert.equal(
    (await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, a))
      .status,
    200,
  );
  assert.equal(
    (await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, a))
      .status,
    200,
  );
  assert.equal(
    (
      await ctx.pool.query("SELECT stock FROM products WHERE id=?", [
        product.id,
      ])
    ).rows[0].stock,
    20,
  );
});
test("two customers competing for last stock cannot oversell", async () => {
  await ctx.pool.query("UPDATE products SET stock=1 WHERE id=?", [product.id]);
  await cart(a);
  await cart(b);
  const result = await Promise.all([
    checkout(a, addressA),
    checkout(b, addressB),
  ]);
  assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
  const win = result.find((r) => r.status === 201).body.data;
  assert.equal(
    (
      await ctx.pool.query("SELECT stock FROM products WHERE id=?", [
        product.id,
      ])
    ).rows[0].stock,
    0,
  );
  const owner = win.userId === a.id ? a : b;
  await ctx.request("/orders/" + win.id + "/cancel", "POST", {}, owner);
  await ctx.pool.query("UPDATE products SET stock=20 WHERE id=?", [product.id]);
});
test("voucher limit is atomic and cancellation releases the reservation", async () => {
  const code = "TEST" + Date.now();
  const voucher = await ctx.request(
    "/admin/vouchers",
    "POST",
    {
      code,
      discountType: "PERCENT",
      discountValue: 10,
      minOrderAmount: 0,
      usageLimit: 1,
      perUserLimit: 1,
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: new Date(Date.now() + 86400000).toISOString(),
    },
    admin,
  );
  assert.equal(voucher.status, 201);
  await cart(a);
  await cart(b);
  const results = await Promise.all([
    checkout(a, addressA, randomUUID(), { voucherCode: code }),
    checkout(b, addressB, randomUUID(), { voucherCode: code }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const win = results.find((r) => r.status === 201).body.data;
  assert.equal(win.discountAmount, 10000);
  await ctx.request(
    "/orders/" + win.id + "/cancel",
    "POST",
    {},
    win.userId === a.id ? a : b,
  );
  const reservations = await ctx.pool.query(
    "SELECT count(*) AS count FROM voucher_redemptions WHERE voucher_id=? AND status IN ('RESERVED','CONSUMED')",
    [voucher.body.data.id],
  );
  assert.equal(reservations.rows[0].count, 0);
});
test("SePay verifies signature, rejects wrong transfers and processes repeats exactly once", async () => {
  await cart(a);
  const order = (await checkout(a, addressA)).body.data;
  assert.ok(order.payment.qrUrl.includes("vietqr.app"));
  assert.equal(
    (await webhook(order, {}, { "X-SePay-Signature": "sha256=invalid" }))
      .status,
    401,
  );
  for (const bad of [
    { accountNumber: "wrong" },
    { transferAmount: 1 },
    { transferType: "out" },
    { gateway: "wrong" },
    { code: "UNKNOWN" },
  ]) {
    assert.equal((await webhook(order, bad)).status, 200);
    assert.equal(
      (await ctx.request("/orders/" + order.id, "GET", undefined, a)).body.data
        .status,
      "PENDING_PAYMENT",
    );
  }
  const id = Math.floor(Math.random() * 1e12);
  const responses = await Promise.all([
    webhook(order, { id }),
    webhook(order, { id }),
  ]);
  assert.ok(responses.every((r) => r.status === 200));
  const updated = (
    await ctx.request("/orders/" + order.id, "GET", undefined, a)
  ).body.data;
  assert.equal(updated.status, "CONFIRMED");
  assert.equal(updated.payment.status, "PAID");
  assert.equal(updated.canCancel, true);
  const cancelled = await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, a);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, "CANCELLED");
  assert.equal(cancelled.body.data.payment.status, "NEEDS_REVIEW");
  assert.equal(cancelled.body.data.canCancel, false);
  assert.equal(
    (
      await ctx.pool.query(
        "SELECT count(*) AS count FROM payment_events WHERE provider_event_id=?",
        [String(id)],
      )
    ).rows[0].count,
    1,
  );
});
test("expiry restores stock once; late payment requires review and cannot revive the order", async () => {
  await cart(a);
  const order = (await checkout(a, addressA)).body.data;
  const reserved = (
    await ctx.pool.query("SELECT stock FROM products WHERE id=?", [product.id])
  ).rows[0].stock;
  await ctx.pool.query(
    "UPDATE orders SET expires_at=DATE_SUB(NOW(3), INTERVAL 1 MINUTE) WHERE id=?",
    [order.id],
  );
  await Promise.all([expireOrders(ctx.pool), expireOrders(ctx.pool)]);
  assert.equal(
    (
      await ctx.pool.query("SELECT stock FROM products WHERE id=?", [
        product.id,
      ])
    ).rows[0].stock,
    reserved + 1,
  );
  assert.equal((await webhook(order)).status, 200);
  const late = (await ctx.request("/orders/" + order.id, "GET", undefined, a))
    .body.data;
  assert.equal(late.status, "EXPIRED");
  assert.equal(late.payment.status, "NEEDS_REVIEW");
});
test("restoration still works after Admin sets a high available stock", async () => {
  await cart(a);
  const order = (await checkout(a, addressA)).body.data;
  await ctx.pool.query("UPDATE products SET stock=1000000 WHERE id=?", [
    product.id,
  ]);
  await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, a);
  assert.equal(
    (
      await ctx.pool.query("SELECT stock FROM products WHERE id=?", [
        product.id,
      ])
    ).rows[0].stock,
    1000001,
  );
  await ctx.pool.query("UPDATE products SET stock=20 WHERE id=?", [product.id]);
});

test("cart quantities are validated, totals update, and removal is isolated to the owner", async () => {
  const user = await ctx.user();
  const other = await ctx.user();
  const put = (quantity, session = user) => ctx.request("/cart/items/" + product.id, "PUT", { quantity }, session);
  assert.equal((await put(2)).body.data.subtotal, product.price * 2);
  assert.equal((await put(3)).body.data.subtotal, product.price * 3);
  for (const quantity of [0, -1, 1.5, 100, "2", null])
    assert.equal((await put(quantity)).status, 422);
  assert.equal((await put(21)).status, 409);
  assert.equal((await put(1, other)).status, 200);
  await ctx.request("/cart/items/" + product.id, "DELETE", undefined, other);
  assert.equal((await ctx.request("/cart", "GET", undefined, user)).body.data.items[0].quantity, 3);
  const deleted = await ctx.request("/cart/items/" + product.id, "DELETE", undefined, user);
  assert.deepEqual(deleted.body.data, { items: [], subtotal: 0 });
});

test("checkout rollback preserves cart and inventory; saved order snapshots survive product and address edits", async () => {
  const user = await ctx.user();
  const address = (await ctx.request("/addresses", "POST", shippingAddress, user)).body.data;
  await cart(user, 2);
  const stock = (await ctx.pool.query("SELECT stock FROM products WHERE id=?", [product.id])).rows[0].stock;
  const countOrders = async () => (await ctx.pool.query("SELECT count(*) AS count FROM orders WHERE user_id=?", [user.id])).rows[0].count;
  assert.equal((await checkout(user, address, randomUUID(), { voucherCode: "INVALID-CODE" })).status, 409);
  assert.equal(await countOrders(), 0);
  assert.equal((await ctx.request("/cart", "GET", undefined, user)).body.data.items[0].quantity, 2);
  assert.equal((await ctx.pool.query("SELECT stock FROM products WHERE id=?", [product.id])).rows[0].stock, stock);
  const order = (await checkout(user, address)).body.data;
  try {
    const saved = (await ctx.pool.query("SELECT * FROM orders WHERE id=?", [order.id])).rows[0];
    const lines = (await ctx.pool.query("SELECT * FROM order_items WHERE order_id=?", [order.id])).rows;
    assert.equal(saved.total, product.price * 2 + ctx.config.manualShippingFee);
    assert.equal(lines[0].quantity, 2);
    assert.equal(lines[0].line_total, product.price * 2);
    assert.equal(saved.shipping_address.recipient_name, shippingAddress.recipientName);
    await ctx.pool.query("UPDATE products SET price=price+1000 WHERE id=?", [product.id]);
    await ctx.request("/addresses/" + address.id, "PATCH", { recipientName: "Tên mới" }, user);
    const reloaded = (await ctx.request("/orders/" + order.id, "GET", undefined, user)).body.data;
    assert.equal(reloaded.items[0].unitPrice, product.price);
    assert.equal(reloaded.shippingAddress.recipientName, shippingAddress.recipientName);
    assert.equal(await countOrders(), 1);
    assert.equal((await checkout(user, address)).body.error.code, "EMPTY_CART");
  } finally {
    await ctx.pool.query("UPDATE products SET price=? WHERE id=?", [product.price, product.id]);
    await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, user);
  }
});
