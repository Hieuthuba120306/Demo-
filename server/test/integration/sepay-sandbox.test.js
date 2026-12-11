import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import { setup } from "./helpers.js";

test("Sandbox checkout signs return URLs; only valid IPN can settle a payment", async (t) => {
  const config = {
    appOrigin: "https://shop.example.test",
    sepayEnabled: false,
    sepaySandboxEnabled: true,
    sepaySandboxMerchant: "test-merchant",
    sepaySandboxSecret: "spsk_test_fixture",
    sepaySandboxIpnSecret: "ipn-fixture",
  };
  const ctx = await setup(config);
  t.after(() => ctx.close());
  const buyer = await ctx.user();
  const other = await ctx.user();
  const { body: products } = await ctx.request("/products");
  const product = products.data.find((item) => item.stock >= 2);
  assert.ok(product);
  const { body: { data: address } } = await ctx.request("/addresses", "POST", {
    recipientName: "Nguyễn An",
    phone: "0901234567",
    addressLine: "12 Đường A",
    ward: "Phường A",
    province: "Hà Nội",
  }, buyer);
  async function placeOrder() {
    assert.equal((await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, buyer)).status, 200);
    const result = await ctx.request("/orders", "POST", {
      addressId: address.id,
      paymentMethod: "SEPAY",
    }, buyer, { "Idempotency-Key": randomUUID() });
    assert.equal(result.status, 201);
    return result.body.data;
  }
  function ipn(order, status, secret = config.sepaySandboxIpnSecret) {
    return ctx.request("/webhooks/sepay-sandbox", "POST", {
      notification_type: "ORDER_PAID",
      order: {
        order_invoice_number: order.payment.paymentCode,
        order_status: "CAPTURED",
        order_currency: "VND",
        order_amount: order.total + ".00",
      },
      transaction: {
        transaction_id: randomUUID(),
        transaction_type: "PAYMENT",
        transaction_status: status,
        transaction_currency: "VND",
        transaction_amount: order.total,
      },
    }, undefined, { "X-Secret-Key": secret });
  }
  const order = await placeOrder();
  assert.equal(order.payment.qrUrl, null);
  const path = "/orders/" + order.id;
  assert.equal((await ctx.request(path + "/payment/sandbox", "POST", {}, other)).status, 404);
  const { body: { data: form } } = await ctx.request(path + "/payment/sandbox", "POST", {}, buyer);
  assert.equal(form.action, "https://pay-sandbox.sepay.vn/v1/checkout/init");
  const fields = Object.fromEntries(form.fields);
  assert.equal(fields.signature, createHmac("sha256", config.sepaySandboxSecret)
    .update(form.fields.filter(([key]) => key !== "lang" && key !== "signature")
      .map(([key, value]) => key + "=" + value).join(","))
    .digest("base64"));
  for (const result of ["success", "error", "cancel"]) {
    const response = await fetch(fields[result + "_url"].replace(config.appOrigin, ctx.base));
    assert.equal(response.status, 200);
  }
  assert.equal((await ipn(order, "APPROVED", "wrong")).status, 401);
  assert.equal((await ipn(order, "DECLINED")).status, 200);
  assert.equal((await ctx.request(path, "GET", undefined, buyer)).body.data.payment.status, "PENDING");
  assert.equal((await ipn(order, "APPROVED")).status, 200);
  const paid = (await ctx.request(path, "GET", undefined, buyer)).body.data;
  assert.equal(paid.payment.status, "PAID");
  assert.equal(paid.status, "CONFIRMED");

  const abandoned = await placeOrder();
  const cancel = await ctx.request("/orders/" + abandoned.id + "/cancel", "POST", {}, buyer);
  assert.equal(cancel.body.data.status, "CANCELLED");
  assert.equal(cancel.body.data.payment.status, "CANCELLED");
});
