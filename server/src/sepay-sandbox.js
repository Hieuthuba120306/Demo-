import { createHmac } from "node:crypto";
import { z } from "zod";
import { insertUniqueReturning, transaction } from "./db.js";
import { fail } from "./http.js";
import { sepaySandboxGateway } from "./orders.js";
import { digest, equalSecret } from "./security.js";

export const sandboxCheckoutOrigin = "https://pay-sandbox.sepay.vn";

export function sandboxCheckout(config, order) {
  if (!config.sepaySandboxEnabled || !order.payment?.sandbox)
    fail(409, "SANDBOX_UNAVAILABLE", "Đơn hàng này không sử dụng SePay Sandbox.");
  if (
    order.status !== "PENDING_PAYMENT" ||
    order.payment.status !== "PENDING" ||
    Date.parse(order.expires_at) <= Date.now()
  )
    fail(409, "PAYMENT_CLOSED", "Đơn hàng không còn chờ thanh toán.");
  const returnUrl = (result) => {
    const url = new URL("/orders.html", config.appOrigin);
    url.searchParams.set("id", order.id);
    url.searchParams.set("paymentReturn", result);
    return url.href;
  };
  const fields = [
    ["order_amount", String(order.payment.amount)],
    ["merchant", config.sepaySandboxMerchant],
    ["currency", "VND"],
    ["operation", "PURCHASE"],
    ["order_description", "Wonderlab " + order.order_code],
    ["order_invoice_number", order.payment.paymentCode],
    ["success_url", returnUrl("success")],
    ["error_url", returnUrl("error")],
    ["cancel_url", returnUrl("cancel")],
  ];
  const signature = createHmac("sha256", config.sepaySandboxSecret)
    .update(fields.map(([name, value]) => name + "=" + value).join(","))
    .digest("base64");
  return {
    action: sandboxCheckoutOrigin + "/v1/checkout/init",
    fields: [...fields, ["lang", "vi"], ["signature", signature]],
  };
}

const identifier = z.string().min(1).max(100);
const amount = z.union([z.number(), z.string().regex(/^\d+(?:\.0+)?$/)])
  .transform(Number)
  .refine((value) => Number.isSafeInteger(value) && value > 0);
const notification = z.object({
  notification_type: z.enum(["ORDER_PAID", "TRANSACTION_VOID"]),
  order: z.object({
    order_invoice_number: identifier,
    order_status: identifier,
    order_currency: identifier,
    order_amount: amount,
  }),
  transaction: z.object({
    transaction_id: z.string().min(1).max(120),
    transaction_type: identifier,
    transaction_status: identifier,
    transaction_currency: identifier,
    transaction_amount: amount,
  }),
});

export async function handleSandboxIpn(pool, config, body, secret) {
  if (!config.sepaySandboxEnabled || !config.sepaySandboxIpnSecret ||
      !equalSecret(secret, config.sepaySandboxIpnSecret))
    fail(401, "INVALID_IPN_SECRET", "IPN không hợp lệ.");

  const event = notification.parse(body);
  const { order, transaction: transfer } = event;
  const providerEventId = digest(event.notification_type + ":" + transfer.transaction_id).slice(0, 40);
  return transaction(pool, async (client) => {
    const inserted = await insertUniqueReturning(
      client,
      "payment_events",
      "provider,provider_event_id,processing_status,received_amount,payload",
      "?,?,'RECEIVED',?,?",
      [sepaySandboxGateway, providerEventId, transfer.transaction_amount, event],
    );
    if (!inserted.rowCount) return;

    const reference = (
      await client.query(
        "SELECT id,order_id FROM payments WHERE payment_code=? AND gateway=?",
        [order.order_invoice_number, sepaySandboxGateway],
      )
    ).rows[0];

    let status = "NEEDS_REVIEW";
    let reason = "UNKNOWN_PAYMENT_CODE";
    if (reference) {
      const storedOrder = (
        await client.query("SELECT * FROM orders WHERE id=? FOR UPDATE", [reference.order_id])
      ).rows[0];
      const payment = (
        await client.query("SELECT * FROM payments WHERE id=? FOR UPDATE", [reference.id])
      ).rows[0];
      if (order.order_currency !== "VND" || transfer.transaction_currency !== "VND" ||
          order.order_amount !== payment.amount || transfer.transaction_amount !== payment.amount) {
        reason = "AMOUNT_OR_CURRENCY_MISMATCH";
      } else if (event.notification_type === "TRANSACTION_VOID") {
        reason = "SANDBOX_VOID_REQUIRES_REVIEW";
        if (payment.status === "PAID")
          await client.query("UPDATE payments SET status='NEEDS_REVIEW' WHERE id=?", [payment.id]);
      } else if (order.order_status !== "CAPTURED" || transfer.transaction_type !== "PAYMENT" ||
          transfer.transaction_status !== "APPROVED") {
        status = "IGNORED";
        reason = "NOT_APPROVED";
      } else if (payment.status === "PAID" || payment.provider_reference === transfer.transaction_id) {
        status = "IGNORED";
        reason = "PAYMENT_ALREADY_PROCESSED";
      } else if (storedOrder.status !== "PENDING_PAYMENT" || payment.status !== "PENDING" ||
          storedOrder.expires_at <= new Date()) {
        reason = "ORDER_CLOSED_OR_EXPIRED";
        await client.query("UPDATE payments SET status='NEEDS_REVIEW' WHERE id=?", [payment.id]);
      } else {
        await client.query(
          "UPDATE payments SET status='PAID',provider_reference=?,paid_at=now() WHERE id=?",
          [transfer.transaction_id, payment.id],
        );
        await client.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [storedOrder.id]);
        if (storedOrder.voucher_id)
          await client.query("SELECT id FROM vouchers WHERE id=? FOR UPDATE", [storedOrder.voucher_id]);
        await client.query(
          "UPDATE voucher_redemptions SET status='CONSUMED' WHERE order_id=? AND status='RESERVED'",
          [storedOrder.id],
        );
        status = "PROCESSED";
        reason = null;
      }
    }
    await client.query(
      "UPDATE payment_events SET payment_id=?,processing_status=?,reason=?,processed_at=now() WHERE id=?",
      [reference?.id ?? null, status, reason, inserted.rows[0].id],
    );
  });
}
