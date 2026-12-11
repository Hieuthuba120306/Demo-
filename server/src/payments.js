import { insertUniqueReturning } from "./db.js";
import { z } from "zod";
import { transaction } from "./db.js";
import { fail } from "./http.js";
import { verifySePay } from "./security.js";
import { sepaySandboxGateway } from "./orders.js";
const eventSchema = z
  .object({
    id: z
      .union([
        z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        z.string().regex(/^\d{1,30}$/),
      ])
      .transform(String),
    gateway: z.string().min(1).max(100),
    accountNumber: z.string().min(1).max(100),
    code: z.string().max(100).nullable().optional(),
    content: z.string().max(5000).default(""),
    transferType: z.enum(["in", "out"]),
    transferAmount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  })
  .passthrough();
export async function handleSePay(pool, config, raw, headers) {
  if (!config.sepayEnabled)
    fail(503, "PAYMENT_NOT_CONFIGURED", "Thanh toán chưa được cấu hình.");
  if (!Buffer.isBuffer(raw) || !verifySePay(raw, headers, config))
    fail(401, "INVALID_SIGNATURE", "Webhook không hợp lệ.");
  let parsed;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    fail(400, "INVALID_JSON", "JSON không hợp lệ.");
  }
  const event = eventSchema.parse(parsed);
  return transaction(pool, async (client) => {
    const inserted = await insertUniqueReturning(
      client,
      "payment_events",
      "provider_event_id,processing_status,received_amount,payload",
      "?,'RECEIVED',?,?",
      [event.id, event.transferAmount, parsed],
    );
    if (!inserted.rowCount) return; // A concurrent insert waits for the winner's COMMIT or ROLLBACK.
    const eventId = inserted.rows[0].id;
    const code =
      event.code ||
      event.content
        .match(
          new RegExp("\\b" + config.sepayCodePrefix + "[A-F0-9]{24}\\b", "i"),
        )?.[0]
        ?.toUpperCase();
    const initial = (
      await client.query("SELECT * FROM payments WHERE payment_code=?", [
        code ?? "",
      ])
    ).rows[0];
    let reason = null,
      status = "NEEDS_REVIEW";
    if (event.transferType !== "in") {
      reason = "OUTGOING_TRANSFER";
      status = "IGNORED";
    } else if (!initial || initial.gateway === sepaySandboxGateway) reason = "UNKNOWN_PAYMENT_CODE";
    else {
      const order = (
        await client.query("SELECT * FROM orders WHERE id=? FOR UPDATE", [
          initial.order_id,
        ])
      ).rows[0];
      const payment = (
        await client.query("SELECT * FROM payments WHERE id=? FOR UPDATE", [
          initial.id,
        ])
      ).rows[0];
      if (
        event.accountNumber !== payment.account_number ||
        event.gateway.toLowerCase() !== payment.gateway.toLowerCase()
      )
        reason = "WRONG_ACCOUNT_OR_BANK";
      else if (event.transferAmount !== payment.amount)
        reason = "AMOUNT_MISMATCH";
      else if (payment.status === "PAID") reason = "ADDITIONAL_TRANSFER";
      else if (
        order.status !== "PENDING_PAYMENT" ||
        order.expires_at <= new Date()
      ) {
        reason = "ORDER_CLOSED_OR_EXPIRED";
        await client.query(
          "UPDATE payments SET status='NEEDS_REVIEW' WHERE id=?",
          [payment.id],
        );
      } else {
        await client.query(
          "UPDATE payments SET status='PAID',provider_reference=?,paid_at=now() WHERE id=?",
          [event.id, payment.id],
        );
        await client.query("UPDATE orders SET status='CONFIRMED' WHERE id=?", [
          order.id,
        ]);
        if (order.voucher_id)
          await client.query("SELECT id FROM vouchers WHERE id=? FOR UPDATE", [
            order.voucher_id,
          ]);
        await client.query(
          "UPDATE voucher_redemptions SET status='CONSUMED' WHERE order_id=? AND status='RESERVED'",
          [order.id],
        );
        status = "PROCESSED";
      }
    }
    await client.query(
      "UPDATE payment_events SET payment_id=?,processing_status=?,reason=?,processed_at=now() WHERE id=?",
      [initial?.id ?? null, status, reason, eventId],
    );
  });
}
