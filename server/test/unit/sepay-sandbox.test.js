import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { handleSandboxIpn, sandboxCheckout } from "../../src/sepay-sandbox.js";

const config = {
  appOrigin: "https://shop.example.test",
  sepaySandboxEnabled: true,
  sepaySandboxMerchant: "merchant-fixture",
  sepaySandboxSecret: "spsk_test_fixture",
  sepaySandboxIpnSecret: "ipn-fixture",
};
const order = {
  id: "order-id",
  order_code: "WL-FIXTURE",
  status: "PENDING_PAYMENT",
  expires_at: new Date(Date.now() + 60000),
  payment: { sandbox: true, status: "PENDING", amount: 459000, paymentCode: "invoice-fixture" },
};

test("SePay Sandbox signs trusted order fields and all three return URLs in provider order", () => {
  const form = sandboxCheckout(config, order);
  assert.equal(form.action, "https://pay-sandbox.sepay.vn/v1/checkout/init");
  const expected = "order_amount=459000,merchant=merchant-fixture,currency=VND,operation=PURCHASE," +
    "order_description=Wonderlab WL-FIXTURE,order_invoice_number=invoice-fixture," +
    "success_url=https://shop.example.test/orders.html?id=order-id&paymentReturn=success," +
    "error_url=https://shop.example.test/orders.html?id=order-id&paymentReturn=error," +
    "cancel_url=https://shop.example.test/orders.html?id=order-id&paymentReturn=cancel";
  const signature = createHmac("sha256", config.sepaySandboxSecret).update(expected).digest("base64");
  assert.equal(form.fields.at(-1)[1], signature);
  assert.throws(() => sandboxCheckout(config, { ...order, status: "CANCELLED" }), { code: "PAYMENT_CLOSED" });
});

test("SePay Sandbox rejects an unauthenticated IPN before accessing the database", async () => {
  await assert.rejects(handleSandboxIpn(null, config, {}, "wrong"), { code: "INVALID_IPN_SECRET" });
  await assert.rejects(handleSandboxIpn(null, { ...config, sepaySandboxEnabled: false }, {}, config.sepaySandboxIpnSecret), {
    code: "INVALID_IPN_SECRET",
  });
});
