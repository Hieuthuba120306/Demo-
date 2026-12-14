import { insertReturning } from "./db.js";
import { randomBytes } from "node:crypto";
import { transaction } from "./db.js";
import { fail, notFound } from "./http.js";
import { lockCart, claimIntent, finishIntent } from "./cart.js";
import { validVoucher } from "./vouchers.js";

export const codGateway = "COD";

export function paymentDto(payment, order) {
  if (!payment) return null;
  const query = new URLSearchParams({
    acc: payment.account_number,
    bank: payment.bank,
    amount: String(payment.amount),
    des: payment.transfer_content,
    template: "compact",
    holder: payment.account_name,
  });
  return {
    id: payment.id,
    status: payment.status,
    method: payment.gateway === codGateway ? "COD" : "SEPAY",
    amount: payment.amount,
    paymentCode: payment.payment_code,
    bank: payment.bank,
    accountNumber: payment.account_number,
    accountName: payment.account_name,
    transferContent: payment.transfer_content,
    expiresAt: order.expires_at,
    paidAt: payment.paid_at,
    qrUrl:
      payment.gateway !== codGateway &&
      payment.status === "PENDING" &&
      order.status === "PENDING_PAYMENT" &&
      order.expires_at > new Date()
        ? "https://vietqr.app/img?" + query
        : null,
  };
}
export async function getOrder(client, id, userId = null) {
  const {
    rows: [order],
  } = await client.query(
    "SELECT * FROM orders WHERE id=?" + (userId ? " AND user_id=?" : ""),
    userId ? [id, userId] : [id],
  );
  if (!order) notFound();
  const items = (
    await client.query(
      "SELECT * FROM order_items WHERE order_id=? ORDER BY id",
      [id],
    )
  ).rows;
  const payment = (
    await client.query(
      "SELECT * FROM payments WHERE order_id=? ORDER BY created_at DESC LIMIT 1",
      [id],
    )
  ).rows[0];
  const shipment =
    (await client.query("SELECT * FROM shipments WHERE order_id=?", [id]))
      .rows[0] ?? null;
  return {
    ...order,
    items,
    payment: paymentDto(payment, order),
    shipment,
    canCancel: !shipment && cancellableOrderStatuses.includes(order.status),
  };
}
export const cancellableOrderStatuses = ["PENDING_PAYMENT", "CONFIRMED", "PROCESSING"];
export async function checkout(
  pool,
  config,
  userId,
  body,
  key,
  resolveShipping,
) {
  const cod = body.paymentMethod === "COD";
  if (!cod && !config.sepayEnabled)
    fail(503, "PAYMENT_NOT_CONFIGURED", "Thanh toán SePay chưa được cấu hình.");
  return transaction(pool, async (client) => {
    const prior = await claimIntent(client, userId, "CHECKOUT", key, body);
    if (prior)
      return {
        order: await getOrder(client, prior.order_id, userId),
        replayed: true,
      };
    const cartId = await lockCart(client, userId);
    const address = (
      await client.query(
        "SELECT * FROM addresses WHERE id=? AND user_id=? FOR UPDATE",
        [body.addressId, userId],
      )
    ).rows[0];
    if (!address) notFound();
    const items = (
      await client.query(
        `SELECT p.*,i.quantity,c.is_active AS category_active,
      (SELECT path FROM product_images WHERE product_id=p.id ORDER BY position LIMIT 1) AS image
      FROM cart_items i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id
      WHERE i.cart_id=? ORDER BY p.id FOR UPDATE`,
        [cartId],
      )
    ).rows;
    if (!items.length) fail(409, "EMPTY_CART", "Giỏ hàng đang trống.");
    if (items.length > 100)
      fail(422, "CART_LIMIT", "Tối đa 100 loại sản phẩm mỗi đơn.");
    for (const item of items)
      if (
        !item.is_active ||
        !item.category_active ||
        item.stock < item.quantity
      )
        fail(
          409,
          "INSUFFICIENT_STOCK",
          "Sản phẩm ngừng bán hoặc không đủ tồn kho: " + item.name,
        );
    const subtotal = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    if (!Number.isSafeInteger(subtotal))
      fail(422, "AMOUNT_TOO_LARGE", "Tổng tiền vượt giới hạn.");
    const { voucher, discount } = await validVoucher(
      client,
      body.voucherCode,
      userId,
      subtotal,
      true,
    );
    const shipping = await resolveShipping(
      client,
      userId,
      body,
      address,
      items,
    );
    const total = subtotal - discount + shipping.fee;
    if (!Number.isSafeInteger(total) || total <= 0)
      fail(422, "INVALID_TOTAL", "Tổng tiền thanh toán phải lớn hơn 0.");
    const orderCode = "DH" + randomBytes(12).toString("hex").toUpperCase();
    const code =
      config.sepayCodePrefix + randomBytes(12).toString("hex").toUpperCase();
    const {
      rows: [order],
    } = await insertReturning(
      client,
      "orders",
      "user_id,voucher_id,voucher_code,order_code,shipping_address,shipping_method,shipping_quote,subtotal,discount_amount,shipping_fee,total,status,expires_at",
      "?,?,?,?,?,?,?,?,?,?,?,?,DATE_ADD(NOW(3), INTERVAL ? MINUTE)",
      [
        userId,
        voucher?.id ?? null,
        voucher?.code ?? null,
        orderCode,
        address,
        body.shippingMethod,
        shipping,
        subtotal,
        discount,
        shipping.fee,
        total,
        cod ? "CONFIRMED" : "PENDING_PAYMENT",
        config.orderTtlMinutes,
      ],
      "*",
    );
    for (const item of items) {
      await client.query(
        "INSERT INTO order_items(order_id,product_id,product_name,product_slug,image,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?,?,?)",
        [
          order.id,
          item.id,
          item.name,
          item.slug,
          item.image,
          item.price,
          item.quantity,
          item.price * item.quantity,
        ],
      );
      await client.query("UPDATE products SET stock=stock-? WHERE id=?", [
        item.quantity,
        item.id,
      ]);
    }
    await client.query(
      "INSERT INTO payments(order_id,payment_code,amount,bank,gateway,account_number,account_name,transfer_content) VALUES(?,?,?,?,?,?,?,?)",
      [
        order.id,
        code,
        total,
        cod ? "" : config.sepayBank,
        cod ? codGateway : config.sepayGateway,
        cod ? "" : config.sepayAccountNumber,
        cod ? "" : config.sepayAccountName,
        cod ? "" : [config.sepayMemoPrefix, code].filter(Boolean).join(" "),
      ],
    );
    if (voucher)
      await client.query(
        "INSERT INTO voucher_redemptions(voucher_id,user_id,order_id,discount_amount,status) VALUES(?,?,?,?,?)",
        [voucher.id, userId, order.id, discount, cod ? "CONSUMED" : "RESERVED"],
      );
    await client.query("DELETE FROM cart_items WHERE cart_id=?", [cartId]);
    await finishIntent(
      client,
      userId,
      "CHECKOUT",
      key,
      { orderId: order.id },
      order.id,
    );
    return { order: await getOrder(client, order.id, userId), replayed: false };
  });
}
async function releaseOrder(client, order, status) {
  const items = (
    await client.query(
      "SELECT product_id,quantity FROM order_items WHERE order_id=? ORDER BY product_id",
      [order.id],
    )
  ).rows;
  for (const item of items)
    await client.query("SELECT id FROM products WHERE id=? FOR UPDATE", [
      item.product_id,
    ]);
  for (const item of items)
    await client.query("UPDATE products SET stock=stock+? WHERE id=?", [
      item.quantity,
      item.product_id,
    ]);
  if (order.voucher_id)
    await client.query("SELECT id FROM vouchers WHERE id=? FOR UPDATE", [
      order.voucher_id,
    ]);
  await client.query(
    "UPDATE voucher_redemptions SET status='RELEASED' WHERE order_id=? AND status IN ('RESERVED','CONSUMED')",
    [order.id],
  );
  await client.query(
    "UPDATE orders SET status=?,cancelled_at=now() WHERE id=?",
    [status, order.id],
  );
  await client.query(
    "UPDATE payments SET status=? WHERE order_id=? AND status='PENDING'",
    [status, order.id],
  );
}
export async function cancelOrder(pool, id, userId) {
  return transaction(pool, async (client) => {
    const order = (
      await client.query(
        "SELECT * FROM orders WHERE id=? AND user_id=? FOR UPDATE",
        [id, userId],
      )
    ).rows[0];
    if (!order) notFound();
    if (order.status === "CANCELLED" || order.status === "EXPIRED")
      return getOrder(client, id, userId);
    if (
      !cancellableOrderStatuses.includes(order.status) ||
      (await client.query("SELECT 1 FROM shipments WHERE order_id=?", [id])).rowCount
    )
      fail(409, "CANNOT_CANCEL", "Chỉ hủy trực tiếp được đơn chưa tạo vận đơn.");
    await releaseOrder(client, order, "CANCELLED");
    await client.query(
      "UPDATE payments SET status='NEEDS_REVIEW' WHERE order_id=? AND status='PAID'",
      [id],
    );
    return getOrder(client, id, userId);
  });
}

const adminTransitions = {
  PENDING_PAYMENT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "SHIPPED", "CANCELLED"],
  PROCESSING: ["SHIPPED", "DELIVERED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "CANCELLED"],
};

export async function adminUpdateOrderStatus(pool, id, nextStatus) {
  return transaction(pool, async (client) => {
    const order = (
      await client.query("SELECT * FROM orders WHERE id=? FOR UPDATE", [id])
    ).rows[0];
    if (!order) notFound();
    if (order.status === nextStatus) return getOrder(client, id);
    const allowed = adminTransitions[order.status] || [];
    if (!allowed.includes(nextStatus)) {
      fail(
        409,
        "INVALID_TRANSITION",
        `Không thể chuyển trạng thái đơn từ ${order.status} sang ${nextStatus}.`,
      );
    }
    if (nextStatus === "CANCELLED") {
      await releaseOrder(client, order, "CANCELLED");
      await client.query(
        "UPDATE payments SET status='NEEDS_REVIEW' WHERE order_id=? AND status='PAID'",
        [id],
      );
    } else {
      await client.query("UPDATE orders SET status=? WHERE id=?", [
        nextStatus,
        id,
      ]);
      if (nextStatus === "CONFIRMED" && order.voucher_id) {
        await client.query(
          "UPDATE voucher_redemptions SET status='CONSUMED' WHERE order_id=? AND status='RESERVED'",
          [id],
        );
      }
      if (nextStatus === "DELIVERED") {
        await client.query(
          "UPDATE payments SET status='PAID', paid_at=COALESCE(paid_at, NOW(3)) WHERE order_id=? AND gateway=? AND status='PENDING'",
          [id, codGateway],
        );
      }
    }
    return getOrder(client, id);
  });
}

export async function expireOrders(pool) {
  let expired = 0;
  for (let index = 0; index < 50; index++) {
    const released = await transaction(pool, async (client) => {
      const order = (
        await client.query(
          "SELECT * FROM orders WHERE status='PENDING_PAYMENT' AND expires_at<now() ORDER BY id LIMIT 1 FOR UPDATE" +
            (pool.dialect === "tidb" ? "" : " SKIP LOCKED"),
        )
      ).rows[0];
      if (!order) return false;
      await releaseOrder(client, order, "EXPIRED");
      return true;
    });
    if (!released) break;
    expired++;
  }
  await pool.query("DELETE FROM sessions WHERE expires_at<now()");
  await pool.query("DELETE FROM auth_rate_limits WHERE expires_at<now()");
  await pool.query("DELETE FROM shipping_quotes WHERE expires_at<now()");
  return expired;
}
