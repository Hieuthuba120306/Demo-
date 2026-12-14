import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup } from "./helpers.js";

test("a confirmed COD order appears in customer and admin history with its item and payment", async () => {
  const ctx = await setup({ ghnEnabled: false });
  try {
    const buyer = await ctx.user();
    const other = await ctx.user();
    const admin = await ctx.user("ADMIN");
    const product = (await ctx.request("/products/marble-run")).body.data;
    const address = (await ctx.request("/addresses", "POST", {
      recipientName: "Khách kiểm thử COD", phone: "0901234567",
      addressLine: "12 Đường kiểm thử", ward: "Phường A", province: "Hà Nội",
    }, buyer)).body.data;
    assert.equal((await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, buyer)).status, 200);
    const key = randomUUID();
    const payload = { addressId: address.id, paymentMethod: "COD", shippingMethod: "GHN" };
    const created = await ctx.request("/orders", "POST", payload, buyer, { "Idempotency-Key": key });
    assert.equal(created.status, 201);
    const order = created.body.data;
    assert.equal(order.status, "CONFIRMED");
    assert.equal(order.payment.method, "COD");
    assert.equal(order.payment.status, "PENDING");
    assert.equal(order.payment.qrUrl, null);
    const history = await ctx.request("/orders?pageSize=1", "GET", undefined, buyer);
    assert.equal(history.status, 200, JSON.stringify(history.body));
    assert.equal(history.body.meta.total, 1);
    assert.equal(history.body.data[0].id, order.id);
    assert.equal(history.body.data[0].productName, product.name);
    assert.equal(history.body.data[0].image, order.items[0].image);
    assert.equal(history.body.data[0].canCancel, true);
    const stranger = await ctx.request("/orders", "GET", undefined, other);
    assert.equal(stranger.status, 200);
    assert.deepEqual(stranger.body.data, []);
    const dashboard = await ctx.request("/admin/orders?q=" + order.orderCode, "GET", undefined, admin);
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.meta.total, 1);
    assert.equal(dashboard.body.data[0].paymentGateway, "COD");
    assert.equal(dashboard.body.data[0].paymentStatus, "PENDING");
    const replay = await ctx.request("/orders", "POST", payload, buyer, { "Idempotency-Key": key });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.id, order.id);
    const next = await ctx.request("/orders?page=2&pageSize=1", "GET", undefined, buyer);
    assert.equal(next.status, 200);
    assert.deepEqual(next.body.data, []);
    assert.equal((await ctx.request("/orders/" + order.id + "/cancel", "POST", {}, buyer)).status, 200);
  } finally {
    await ctx.close();
  }
});
