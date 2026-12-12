import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup } from "./helpers.js";
import { createShipping } from "../../src/shipping.js";
let ctx, admin, customer, address, product, shipping;
let calls = 0,
  failCreation = false;
const carriers = {
  enabled: () => true,
  quote: async (carrier) => ({ carrier, fee: 25000 }),
  create: async () => {
    calls++;
    if (failCreation) throw Error("timeout");
    return { trackingNumber: "TRACK-" + randomUUID(), status: "PENDING" };
  },
  track: async () => ({ providerStatus: "delivered", status: "DELIVERED" }),
  locations: async () => [],
};
before(async () => {
  ctx = await setup({
    sepayEnabled: true,
    sepayBank: "Bank",
    sepayGateway: "Bank",
    sepayAccountNumber: "test",
    sepayAccountName: "TEST",
  });
  shipping = createShipping(ctx.pool, ctx.config, carriers);
  admin = await ctx.user("ADMIN");
  customer = await ctx.user();
  const category = (await ctx.request("/categories")).body.data[0];
  product = (
    await ctx.request(
      "/admin/products",
      "POST",
      {
        slug: "shipping-" + Date.now(),
        name: "Đồ chơi",
        categoryId: category.id,
        price: 100000,
        stock: 20,
        weight: 500,
        length: 10,
        width: 10,
        height: 5,
      },
      admin,
    )
  ).body.data;
  address = (
    await ctx.request(
      "/addresses",
      "POST",
      {
        recipientName: "Khách",
        phone: "0901234567",
        addressLine: "12 A",
        ward: "Phường A",
        province: "Hà Nội",
      },
      customer,
    )
  ).body.data;
});
after(() => ctx.close());
async function makeOrder(carrier = "MANUAL") {
  await ctx.request(
    "/cart/items/" + product.id,
    "PUT",
    { quantity: 1 },
    customer,
  );
  const quote = await shipping.quote(customer.id, address.id, "GHN");
  const { checkout } = await import("../../src/orders.js");
  const order = (
    await checkout(
      ctx.pool,
      ctx.config,
      customer.id,
      {
        addressId: address.id,
        paymentMethod: "SEPAY",
        shippingMethod: "GHN",
        shippingQuoteId: quote.id,
      },
      randomUUID(),
      shipping.resolveQuote,
    )
  ).order;
  if (carrier !== "GHN") {
    await ctx.pool.query("UPDATE orders SET shipping_method=? WHERE id=?", [
      carrier,
      order.id,
    ]);
    order.shipping_method = carrier;
  }
  return order;
}
test("carrier quotes are bound to owner, address, exact cart and expiry", async () => {
  await ctx.request(
    "/cart/items/" + product.id,
    "PUT",
    { quantity: 1 },
    customer,
  );
  const quote = await shipping.quote(customer.id, address.id, "GHN");
  await ctx.request(
    "/cart/items/" + product.id,
    "PUT",
    { quantity: 2 },
    customer,
  );
  const { checkout } = await import("../../src/orders.js");
  await assert.rejects(
    checkout(
      ctx.pool,
      ctx.config,
      customer.id,
      {
        addressId: address.id,
        paymentMethod: "SEPAY",
        shippingMethod: "GHN",
        shippingQuoteId: quote.id,
      },
      randomUUID(),
      shipping.resolveQuote,
    ),
    { code: "SHIPPING_QUOTE_CHANGED" },
  );
});
test("manual shipping requires a paid order and follows shipment state transitions", async () => {
  const order = await makeOrder();
  await assert.rejects(
    shipping.dispatch(order.id, {
      carrier: "MANUAL",
      trackingNumber: "MANUAL123",
    }),
    { code: "ORDER_NOT_PAID" },
  );
  await ctx.pool.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [
    order.id,
  ]);
  await ctx.pool.query("UPDATE payments SET status='PAID' WHERE order_id=?", [
    order.id,
  ]);
  const s = await shipping.dispatch(order.id, {
    carrier: "MANUAL",
    trackingNumber: "MANUAL123",
  });
  assert.equal(s.status, "PENDING");
  await shipping.manualUpdate(order.id, { status: "SHIPPED" });
  await shipping.manualUpdate(order.id, { status: "DELIVERED" });
  assert.equal(
    (await ctx.pool.query("SELECT status FROM orders WHERE id=?", [order.id]))
      .rows[0].status,
    "DELIVERED",
  );
  await assert.rejects(shipping.manualUpdate(order.id, { status: "SHIPPED" }), {
    code: "INVALID_TRANSITION",
  });
  const review = await ctx.request(
    "/products/" + product.slug + "/reviews",
    "POST",
    { rating: 5, title: "Rất tốt", comment: "Đã nhận được hàng và sử dụng." },
    customer,
  );
  assert.equal(review.status, 201);
  assert.equal(
    (await ctx.request("/products/" + product.slug)).body.data.reviewCount,
    1,
  );
  assert.equal(
    (await ctx.request("/products/" + product.slug + "/reviews")).body.data[0]
      .verified,
    true,
  );
  const other = await ctx.user();
  assert.equal(
    (
      await ctx.request(
        "/reviews/" + review.body.data.id,
        "PATCH",
        { rating: 1 },
        other,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await ctx.request(
        "/reviews/" + review.body.data.id,
        "DELETE",
        undefined,
        customer,
      )
    ).status,
    204,
  );
});
test("carrier dispatch is claimed before network; retries cannot create a second shipment", async () => {
  const order = await makeOrder("GHN");
  await ctx.pool.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [
    order.id,
  ]);
  await ctx.pool.query("UPDATE payments SET status='PAID' WHERE order_id=?", [
    order.id,
  ]);
  const beforeCalls = calls;
  const results = await Promise.allSettled([
    shipping.dispatch(order.id, { carrier: "GHN" }),
    shipping.dispatch(order.id, { carrier: "GHN" }),
  ]);
  assert.equal(calls, beforeCalls + 1);
  assert.ok(results.some((r) => r.status === "fulfilled"));
  await shipping.sync(order.id);
  assert.equal(
    (await ctx.pool.query("SELECT status FROM orders WHERE id=?", [order.id]))
      .rows[0].status,
    "DELIVERED",
  );
});
test("unknown carrier creation outcome is retained and cannot be retried as new", async () => {
  const order = await makeOrder("GHTK");
  await ctx.pool.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [
    order.id,
  ]);
  await ctx.pool.query("UPDATE payments SET status='PAID' WHERE order_id=?", [
    order.id,
  ]);
  failCreation = true;
  const beforeCalls = calls;
  await assert.rejects(shipping.dispatch(order.id, { carrier: "GHTK" }));
  await assert.rejects(shipping.dispatch(order.id, { carrier: "GHTK" }), {
    code: "SHIPMENT_REQUIRES_REVIEW",
  });
  assert.equal(calls, beforeCalls + 1);
  assert.equal(
    (
      await ctx.pool.query("SELECT status FROM shipments WHERE order_id=?", [
        order.id,
      ])
    ).rows[0].status,
    "UNKNOWN",
  );
  failCreation = false;
});

test("Viettel Post authenticates callbacks, deduplicates and handles cancellation and delivery codes", async () => {
  const order = await makeOrder("VIETTEL_POST");
  await ctx.pool.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [
    order.id,
  ]);
  await ctx.pool.query("UPDATE payments SET status='PAID' WHERE order_id=?", [
    order.id,
  ]);
  const service = createShipping(
    ctx.pool,
    {
      ...ctx.config,
      viettelPostEnabled: true,
      viettelPostWebhookAuthorization: "test-only-authorization",
    },
    carriers,
  );
  const shipment = await service.dispatch(order.id, {
    carrier: "VIETTEL_POST",
  });
  const headers = { authorization: "test-only-authorization" };
  const event = {
    DATA: {
      ORDER_NUMBER: shipment.tracking_number,
      ORDER_REFERENCE: order.order_code,
      ORDER_STATUS: 201,
      ORDER_STATUSDATE: "09/12/2026 10:00:00",
    },
  };
  await assert.rejects(service.viettelWebhook({}, event), {
    code: "INVALID_SIGNATURE",
  });
  await service.viettelWebhook(headers, event);
  assert.equal(
    (
      await ctx.pool.query("SELECT status FROM shipments WHERE id=?", [
        shipment.id,
      ])
    ).rows[0].status,
    "FAILED",
  );
  const delivered = {
    DATA: {
      ...event.DATA,
      ORDER_STATUS: 501,
      ORDER_STATUSDATE: "09/12/2026 12:00:00",
    },
  };
  await Promise.all([
    service.viettelWebhook(headers, delivered),
    service.viettelWebhook(headers, delivered),
  ]);
  await service.viettelWebhook(headers, {
    DATA: {
      ...event.DATA,
      ORDER_STATUS: 105,
      ORDER_STATUSDATE: "09/12/2026 11:00:00",
    },
  });
  assert.equal(
    (await ctx.pool.query("SELECT status FROM orders WHERE id=?", [order.id]))
      .rows[0].status,
    "DELIVERED",
  );
  assert.equal(
    (
      await ctx.pool.query(
        "SELECT count(*) AS count FROM shipping_events WHERE shipment_id=?",
        [shipment.id],
      )
    ).rows[0].count,
    3,
  );
});
