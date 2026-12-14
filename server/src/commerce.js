import { insertReturning } from "./db.js";
import { Router } from "express";
import { z } from "zod";
import { transaction } from "./db.js";
import {
  ok,
  fail,
  notFound,
  parsePatch,
  uuid,
  slug,
  money,
  text,
  pageSchema,
  requireAuth,
  requireAdmin,
  requireCustomer,
} from "./http.js";
import { patchRow } from "./catalogue.js";
import { lockCart, getCart, claimIntent, finishIntent } from "./cart.js";
import {
  checkout,
  getOrder,
  cancelOrder,
  adminUpdateOrderStatus,
  cancellableOrderStatuses,
} from "./orders.js";
import { validVoucher, voucherSchema } from "./vouchers.js";
import { countryCodes } from "./auth.js";

const voucherPatchSchema = z
  .object({
    code: text(40)
      .regex(/^[A-Za-z0-9_-]+$/)
      .transform((v) => v.toUpperCase())
      .optional(),
    discountType: z.enum(["PERCENT", "FIXED"]).optional(),
    discountValue: money.min(1).optional(),
    minOrderAmount: money.optional(),
    maxDiscountAmount: money.min(1).nullable().optional(),
    usageLimit: z.number().int().min(1).nullable().optional(),
    perUserLimit: z.number().int().min(1).nullable().optional(),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.iso.datetime({ offset: true }).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const addressSchema = z
  .object({
    recipientName: text(100),
    phone: z.string().regex(/^(?:0|\+84)[0-9]{9,10}$/),
    addressLine: text(200),
    ward: text(100),
    province: text(100),
    countryCode: z.enum(countryCodes).default("VN"),
    carrierCodes: z
      .record(
        z.string(),
        z.union([z.string().max(100), z.number().int().nonnegative()]),
      )
      .default({}),
  })
  .strict();
const checkoutSchema = z
  .object({
    addressId: uuid,
    voucherCode: text(40)
      .transform((v) => v.toUpperCase())
      .optional(),
    paymentMethod: z.enum(["COD", "SEPAY"]),
    shippingMethod: z.literal("GHN").default("GHN"),
    shippingQuoteId: uuid.optional(),
  })
  .strict();
const intentKey = (req) =>
  z
    .string()
    .min(16)
    .max(120)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .parse(req.get("Idempotency-Key"));
export function commerceRoutes(
  pool,
  config,
  resolveShipping = async (_client, _userId, body) => {
    if (body.shippingMethod !== "GHN")
      fail(
        422,
        "CARRIER_UNSUPPORTED",
        "Cửa hàng hiện chỉ giao hàng qua GHN.",
      );
    if (process.env.NODE_ENV === "test" || !config?.ghnEnabled) {
      return { carrier: "GHN", fee: 30000, quoteId: null };
    }
    fail(503, "CARRIER_NOT_CONFIGURED", "GHN chưa được cấu hình.");
  },
) {
  const r = Router();
  r.use(requireAuth);
  r.use(["/cart", "/orders"], requireCustomer);
  r.get("/cart", async (req, res) => ok(res, await getCart(pool, req.user.id)));
  r.put("/cart/items/:id", async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = z
        .object({ quantity: z.number().int().min(1).max(99) })
        .strict()
        .parse(req.body);
    await transaction(pool, async (c) => {
      const cartId = await lockCart(c, req.user.id);
      const p = (
        await c.query(
          "SELECT p.stock,p.is_active,c.is_active AS category_active FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=?",
          [id],
        )
      ).rows[0];
      if (!p) notFound();
      if (!p.is_active || !p.category_active || p.stock < b.quantity)
        fail(409, "INSUFFICIENT_STOCK", "Số lượng vượt tồn kho.");
      const count = (
        await c.query(
          "SELECT count(*) AS count FROM cart_items WHERE cart_id=?",
          [cartId],
        )
      ).rows[0].count;
      if (
        count >= 100 &&
        !(
          await c.query(
            "SELECT 1 FROM cart_items WHERE cart_id=? AND product_id=?",
            [cartId, id],
          )
        ).rowCount
      )
        fail(422, "CART_LIMIT", "Tối đa 100 loại sản phẩm.");
      await c.query(
        "INSERT INTO cart_items(cart_id,product_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)",
        [cartId, id, b.quantity],
      );
    });
    ok(res, await getCart(pool, req.user.id));
  });
  r.delete("/cart/items/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (c) => {
      const cartId = await lockCart(c, req.user.id);
      await c.query("DELETE FROM cart_items WHERE cart_id=? AND product_id=?", [
        cartId,
        id,
      ]);
    });
    ok(res, await getCart(pool, req.user.id));
  });
  r.post("/cart/merge", async (req, res) => {
    const b = z
        .object({
          items: z
            .array(
              z
                .object({ slug, quantity: z.number().int().min(1).max(99) })
                .strict(),
            )
            .max(100),
        })
        .strict()
        .parse(req.body),
      key = intentKey(req);
    await transaction(pool, async (c) => {
      if (await claimIntent(c, req.user.id, "CART_MERGE", key, b)) return;
      const cartId = await lockCart(c, req.user.id);
      for (const item of b.items) {
        const p = (
          await c.query(
            "SELECT p.*,cat.is_active AS category_active FROM products p JOIN categories cat ON cat.id=p.category_id WHERE p.slug=?",
            [item.slug],
          )
        ).rows[0];
        if (!p || !p.is_active || !p.category_active)
          fail(
            409,
            "PRODUCT_UNAVAILABLE",
            "Sản phẩm không còn bán: " + item.slug,
          );
        const old =
          (
            await c.query(
              "SELECT quantity FROM cart_items WHERE cart_id=? AND product_id=?",
              [cartId, p.id],
            )
          ).rows[0]?.quantity ?? 0;
        if (old + item.quantity > 99 || old + item.quantity > p.stock)
          fail(409, "INSUFFICIENT_STOCK", "Không đủ tồn kho: " + p.name);
        await c.query(
          "INSERT INTO cart_items(cart_id,product_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)",
          [cartId, p.id, old + item.quantity],
        );
      }
      if (
        (
          await c.query(
            "SELECT count(*) AS count FROM cart_items WHERE cart_id=?",
            [cartId],
          )
        ).rows[0].count > 100
      )
        fail(422, "CART_LIMIT", "Tối đa 100 loại sản phẩm.");
      await finishIntent(c, req.user.id, "CART_MERGE", key, { merged: true });
    });
    ok(res, await getCart(pool, req.user.id));
  });
  r.get("/addresses", async (req, res) => {
    const rows = (
      await pool.query(
          `SELECT a.id,a.user_id,a.address_type,a.recipient_name,a.phone,a.address_line,a.ward,a.province,
                  a.country_code,a.carrier_codes,a.is_default,a.created_at,a.updated_at,
                  EXISTS(SELECT 1 FROM orders o WHERE o.user_id=a.user_id
                    AND JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.recipient_name'))=a.recipient_name
                    AND JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.phone'))=a.phone
                    AND JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.address_line'))=a.address_line
                    AND JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.ward'))=a.ward
                    AND JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.province'))=a.province) AS used_in_order
           FROM addresses a WHERE a.user_id=? ORDER BY a.is_default DESC,a.created_at DESC`,
          [req.user.id],
      )
    ).rows;
    const seen = new Set();
    const unique = rows.filter((address) => {
      const key = [
        address.address_type,
        address.recipient_name,
        address.phone,
        address.address_line,
        address.ward,
        address.province,
        address.country_code,
      ]
        .map((value) => String(value || "").trim().toLocaleLowerCase())
        .join("\u0000");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    ok(res, unique);
  });
  r.post("/addresses", async (req, res) => {
    const b = addressSchema.parse(req.body);
    const created = await transaction(pool, async (client) => {
      await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [req.user.id]);
      const existing = await client.query(
        "SELECT id FROM addresses WHERE default_shipping_owner=?",
        [req.user.id],
      );
      const duplicate = await client.query(
        `SELECT * FROM addresses WHERE user_id=? AND address_type='SHIPPING'
          AND LOWER(TRIM(recipient_name))=LOWER(TRIM(?))
          AND phone=? AND LOWER(TRIM(address_line))=LOWER(TRIM(?))
          AND LOWER(TRIM(ward))=LOWER(TRIM(?))
          AND LOWER(TRIM(province))=LOWER(TRIM(?))
          AND country_code=? ORDER BY is_default DESC,created_at DESC LIMIT 1`,
        [
          req.user.id,
          b.recipientName,
          b.phone,
          b.addressLine,
          b.ward,
          b.province,
          b.countryCode,
        ],
      );
      if (duplicate.rowCount) return duplicate.rows[0];
      return (
        await insertReturning(
          client,
          "addresses",
          "user_id,recipient_name,phone,address_line,ward,province,country_code,carrier_codes,is_default",
          "?,?,?,?,?,?,?,?,?",
          [
            req.user.id,
            b.recipientName,
            b.phone,
            b.addressLine,
            b.ward,
            b.province,
            b.countryCode,
            b.carrierCodes,
            !existing.rowCount,
          ],
          "*",
        )
      ).rows[0];
    });
    ok(res, created, 201);
  });
  r.patch("/addresses/:id", async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = parsePatch(addressSchema, req.body);
    const result = await transaction(pool, async (c) => {
      if (
        !(
          await c.query(
            "SELECT id FROM addresses WHERE id=? AND user_id=? FOR UPDATE",
            [id, req.user.id],
          )
        ).rowCount
      )
        notFound();
      return patchRow(c, "addresses", id, b, {
        recipientName: "recipient_name",
        phone: "phone",
        addressLine: "address_line",
        ward: "ward",
        province: "province",
        countryCode: "country_code",
        carrierCodes: "carrier_codes",
      });
    });
    ok(res, result);
  });
  r.put("/addresses/:id/default", async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (client) => {
      await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [req.user.id]);
      const address = await client.query(
        "SELECT id FROM addresses WHERE id=? AND user_id=? AND address_type='SHIPPING' FOR UPDATE",
        [id, req.user.id],
      );
      if (!address.rowCount) notFound();
      await client.query(
        "UPDATE addresses SET is_default=FALSE WHERE default_shipping_owner=? AND id<>?",
        [req.user.id, id],
      );
      await client.query("UPDATE addresses SET is_default=TRUE WHERE id=?", [id]);
    });
    res.sendStatus(204);
  });
  r.delete("/addresses/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (client) => {
      const userId = req.user.id;
      await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [userId]);
      const { rows: [address] } = await client.query(
        "SELECT is_default FROM addresses WHERE id=? AND user_id=? FOR UPDATE",
        [id, userId],
      );
      if (!address) notFound();
      await client.query("DELETE FROM addresses WHERE id=?", [id]);
      if (address.is_default)
        await client.query(
          "UPDATE addresses SET is_default=TRUE WHERE user_id=? AND address_type='SHIPPING' ORDER BY created_at,id LIMIT 1",
          [userId],
        );
    });
    res.sendStatus(204);
  });
  r.post("/vouchers/preview", async (req, res) => {
    const b = z
        .object({ code: text(40) })
        .strict()
        .parse(req.body),
      cart = await getCart(pool, req.user.id);
    const v = await validVoucher(pool, b.code, req.user.id, cart.subtotal);
    ok(res, {
      code: v.voucher.code,
      discount: v.discount,
      subtotal: cart.subtotal,
    });
  });
  r.post("/orders", async (req, res) => {
    const b = checkoutSchema.parse(req.body),
      key = intentKey(req);
    const result = await checkout(
      pool,
      config,
      req.user.id,
      b,
      key,
      resolveShipping,
    );
    ok(res, result.order, result.replayed ? 200 : 201);
  });
  r.get("/orders", async (req, res) => {
    // TiDB rejects subqueries in JOIN ON; scalar selects keep one row per order.
    const q = pageSchema.strict().parse(req.query);
    const total = (
      await pool.query("SELECT count(*) AS count FROM orders WHERE user_id=?", [
        req.user.id,
      ])
    ).rows[0].count;
    ok(
      res,
      (
        await pool.query(
          `SELECT o.id,o.order_code,o.status,o.total,o.created_at,o.expires_at,
                  (SELECT image FROM order_items WHERE order_id=o.id ORDER BY id LIMIT 1) AS image,
                  (SELECT product_name FROM order_items WHERE order_id=o.id ORDER BY id LIMIT 1) AS product_name,
                  NOT EXISTS (SELECT 1 FROM shipments WHERE order_id=o.id) AS no_shipment
           FROM orders o
           WHERE o.user_id=? ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?`,
          [req.user.id, q.pageSize, (q.page - 1) * q.pageSize],
        )
      ).rows.map(({ no_shipment, ...order }) => ({
        ...order,
        canCancel: Boolean(no_shipment) && cancellableOrderStatuses.includes(order.status),
      })),
      200,
      { ...q, total },
    );
  });
  r.get("/orders/:id", async (req, res) =>
    ok(res, await getOrder(pool, uuid.parse(req.params.id), req.user.id)),
  );
  r.get("/orders/:id/payment", async (req, res) =>
    ok(
      res,
      (await getOrder(pool, uuid.parse(req.params.id), req.user.id)).payment,
    ),
  );
  r.post("/orders/:id/cancel", async (req, res) => {
    z.object({}).strict().parse(req.body);
    ok(res, await cancelOrder(pool, uuid.parse(req.params.id), req.user.id));
  });
  r.get("/admin/orders", requireAdmin, async (req, res) => {
    // Select both fields from the same newest payment, including timestamp ties.
    const q = pageSchema
      .extend({
        q: z.string().max(120).optional(),
        status: z
          .enum([
            "PENDING_PAYMENT",
            "CONFIRMED",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED",
            "EXPIRED",
          ])
          .optional(),
      })
      .strict()
      .parse(req.query);
    const where = [];
    const values = [];
    if (q.status) {
      where.push("o.status = ?");
      values.push(q.status);
    }
    if (q.q && q.q.trim()) {
      const term = "%" + q.q.trim() + "%";
      where.push(
        "(o.order_code LIKE ? OR JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.recipient_name')) LIKE ? OR JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address,'$.phone')) LIKE ?)",
      );
      values.push(term, term, term);
    }
    const clause = where.length ? " WHERE " + where.join(" AND ") : "";
    const total = (
      await pool.query("SELECT count(*) AS count FROM orders o" + clause, values)
    ).rows[0].count;
    const rows = (
      await pool.query(
        `SELECT o.*,
                (SELECT gateway FROM payments WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1) AS payment_gateway,
                (SELECT status FROM payments WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1) AS payment_status
         FROM orders o` +
          clause +
          " ORDER BY o.created_at DESC LIMIT ? OFFSET ?",
        [...values, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    ok(res, rows, 200, { page: q.page, pageSize: q.pageSize, total });
  });
  r.get("/admin/orders/:id", requireAdmin, async (req, res) =>
    ok(res, await getOrder(pool, uuid.parse(req.params.id))),
  );
  r.patch("/admin/orders/:id/status", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = z
        .object({
          status: z.enum([
            "CONFIRMED",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED",
          ]),
        })
        .strict()
        .parse(req.body);
    ok(res, await adminUpdateOrderStatus(pool, id, b.status));
  });
  r.get("/admin/vouchers", requireAdmin, async (req, res) => {
    const q = pageSchema.strict().parse(req.query);
    ok(
      res,
      (
        await pool.query(
          `SELECT v.*,
                  (SELECT COUNT(*) FROM voucher_redemptions vr WHERE vr.voucher_id=v.id AND vr.status IN ('RESERVED','CONSUMED')) AS used_count
           FROM vouchers v ORDER BY v.created_at DESC LIMIT ? OFFSET ?`,
          [q.pageSize, (q.page - 1) * q.pageSize],
        )
      ).rows,
      200,
      {
        ...q,
        total: (await pool.query("SELECT count(*) AS count FROM vouchers"))
          .rows[0].count,
      },
    );
  });
  r.post("/admin/vouchers", requireAdmin, async (req, res) => {
    const b = voucherSchema.parse(req.body);
    ok(
      res,
      (
        await insertReturning(
          pool,
          "vouchers",
          "code,discount_type,discount_value,min_order_amount,max_discount_amount,usage_limit,per_user_limit,starts_at,ends_at,is_active",
          "?,?,?,?,?,?,?,?,?,?",
          [
            b.code,
            b.discountType,
            b.discountValue,
            b.minOrderAmount,
            b.maxDiscountAmount ?? null,
            b.usageLimit ?? null,
            b.perUserLimit ?? null,
            new Date(b.startsAt),
            new Date(b.endsAt),
            b.isActive,
          ],
          "*",
        )
      ).rows[0],
      201,
    );
  });
  r.patch("/admin/vouchers/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = parsePatch(voucherPatchSchema, req.body);
    ok(
      res,
      await patchRow(pool, "vouchers", id, b, {
        code: "code",
        discountType: "discount_type",
        discountValue: "discount_value",
        minOrderAmount: "min_order_amount",
        maxDiscountAmount: "max_discount_amount",
        usageLimit: "usage_limit",
        perUserLimit: "per_user_limit",
        startsAt: "starts_at",
        endsAt: "ends_at",
        isActive: "is_active",
      }),
    );
  });
  r.get("/admin/payment-events", requireAdmin, async (req, res) => {
    const q = pageSchema.strict().parse(req.query);
    ok(
      res,
      (
        await pool.query(
          "SELECT id,payment_id,provider_event_id,processing_status,received_amount,reason,received_at FROM payment_events ORDER BY received_at DESC LIMIT ? OFFSET ?",
          [q.pageSize, (q.page - 1) * q.pageSize],
        )
      ).rows,
      200,
      {
        ...q,
        total: (
          await pool.query("SELECT count(*) AS count FROM payment_events")
        ).rows[0].count,
      },
    );
  });
  return r;
}
