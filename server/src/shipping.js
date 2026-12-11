import { insertUniqueReturning } from "./db.js";
import { updateReturning, insertReturning } from "./db.js";
import { Router } from "express";
import { z } from "zod";
import { transaction } from "./db.js";
import { getCart } from "./cart.js";
import { codGateway } from "./orders.js";
import { digest, equalSecret } from "./security.js";
import {
  ok,
  fail,
  notFound,
  uuid,
  text,
  requireAuth,
  requireAdmin,
} from "./http.js";
export const carrierSchema = z.enum(["MANUAL", "GHN", "GHTK", "VIETTEL_POST"]);
const externalCarrier = carrierSchema.exclude(["MANUAL"]);
function fingerprint(address, items) {
  return digest(
    JSON.stringify({
      address: {
        id: address.id,
        name: address.recipient_name,
        phone: address.phone,
        line: address.address_line,
        ward: address.ward,
        province: address.province,
        codes: Object.entries(address.carrier_codes).sort(),
      },
      items: items
        .map((i) => ({
          id: i.product_id ?? i.id,
          name: i.name,
          quantity: i.quantity,
          price: i.price,
          weight: i.weight,
          length: i.length,
          width: i.width,
          height: i.height,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    }),
  );
}
function parcelFor(items, padding) {
  if (!items.length) fail(409, "EMPTY_CART", "Giỏ hàng đang trống.");
  for (const item of items)
    if (!item.weight || !item.length || !item.width || !item.height)
      fail(
        409,
        "PACKAGE_NOT_CONFIGURED",
        "Sản phẩm chưa có cân nặng/kích thước vận chuyển. Vui lòng chọn giao thủ công.",
      );
  const parcel = {
    weight: items.reduce((s, i) => s + i.weight * i.quantity, padding),
    length: Math.max(...items.map((i) => i.length)),
    width: Math.max(...items.map((i) => i.width)),
    height: items.reduce((s, i) => s + i.height * i.quantity, 0),
    value: items.reduce((s, i) => s + i.price * i.quantity, 0),
    items: items.map((i) => ({
      name: i.name,
      slug: i.slug,
      quantity: i.quantity,
      price: i.price,
      weight: i.weight,
      length: i.length,
      width: i.width,
      height: i.height,
    })),
  };
  if (
    parcel.weight > 50000 ||
    parcel.height > 200 ||
    !Number.isSafeInteger(parcel.value)
  )
    fail(
      409,
      "PACKAGE_TOO_LARGE",
      "Kiện hàng vượt giới hạn giao tự động; vui lòng chọn giao thủ công.",
    );
  return parcel;
}
export function createShipping(pool, config, carriers) {
  async function applyState(
    client,
    shipment,
    status,
    providerStatus,
    observedAt = new Date(),
  ) {
    if (
      shipment.provider_updated_at &&
      observedAt < shipment.provider_updated_at
    )
      return shipment;
    if (shipment.status === "DELIVERED" && status !== "DELIVERED")
      return shipment;
    if (shipment.status === "SHIPPED" && status === "PENDING") return shipment;
    const updated = (
      await updateReturning(
        client,
        "UPDATE shipments SET status=?,provider_status=?,provider_updated_at=?,shipped_at=CASE WHEN ? IN ('SHIPPED','DELIVERED') THEN coalesce(shipped_at,now()) ELSE shipped_at END,delivered_at=CASE WHEN ?='DELIVERED' THEN coalesce(delivered_at,now()) ELSE delivered_at END WHERE id=?",
        [status, providerStatus, observedAt, status, status, shipment.id],
        "SELECT * FROM shipments WHERE id=?",
        [shipment.id],
      )
    ).rows[0];
    if (status === "SHIPPED")
      await client.query(
        "UPDATE orders SET status='SHIPPED' WHERE id=? AND status IN ('CONFIRMED','PROCESSING')",
        [shipment.order_id],
      );
    if (status === "DELIVERED")
      await client.query(
        "UPDATE orders SET status='DELIVERED' WHERE id=? AND status IN ('CONFIRMED','PROCESSING','SHIPPED')",
        [shipment.order_id],
      );
    return updated;
  }
  const service = {
    async quote(userId, addressId, carrier) {
      if (!carriers.enabled(carrier))
        fail(503, "CARRIER_NOT_CONFIGURED", "Hãng chưa được cấu hình.");
      const address = (
        await pool.query("SELECT * FROM addresses WHERE id=? AND user_id=?", [
          addressId,
          userId,
        ])
      ).rows[0];
      if (!address) notFound();
      if (address.country_code !== "VN") fail(422, "DESTINATION_NOT_SUPPORTED", "Hiện cửa hàng chỉ giao hàng tại Việt Nam. Địa chỉ quốc tế vẫn được lưu trong tài khoản.");
      const { items } = await getCart(pool, userId),
        parcel = parcelFor(items, config.packagePaddingGrams);
      const result = await carriers.quote(carrier, address, parcel);
      return (
        await insertReturning(
          pool,
          "shipping_quotes",
          "user_id,carrier,fingerprint,fee,parcel,expires_at",
          "?,?,?,?,?,DATE_ADD(NOW(3), INTERVAL 10 MINUTE)",
          [userId, carrier, fingerprint(address, items), result.fee, parcel],
          "id,carrier,fee,expires_at",
        )
      ).rows[0];
    },
    async resolveQuote(client, userId, body, address, items) {
      if (address.country_code !== "VN") fail(422, "DESTINATION_NOT_SUPPORTED", "Hiện cửa hàng chỉ giao hàng tại Việt Nam. Vui lòng chọn địa chỉ Việt Nam để đặt hàng.");
      if (body.shippingMethod === "MANUAL")
        return { carrier: "MANUAL", fee: config.manualShippingFee };
      if (!carriers.enabled(body.shippingMethod))
        fail(503, "CARRIER_NOT_CONFIGURED", "Hãng chưa được cấu hình.");
      if (!body.shippingQuoteId)
        fail(
          422,
          "QUOTE_REQUIRED",
          "Vui lòng lấy phí giao hàng trước khi đặt đơn.",
        );
      const quote = (
        await client.query(
          "SELECT * FROM shipping_quotes WHERE id=? AND user_id=? AND carrier=? FOR SHARE",
          [body.shippingQuoteId, userId, body.shippingMethod],
        )
      ).rows[0];
      if (!quote || quote.expires_at <= new Date())
        fail(
          409,
          "SHIPPING_QUOTE_EXPIRED",
          "Phí giao hàng đã hết hạn. Vui lòng lấy phí lại.",
        );
      if (quote.fingerprint !== fingerprint(address, items))
        fail(
          409,
          "SHIPPING_QUOTE_CHANGED",
          "Giỏ hàng hoặc địa chỉ đã thay đổi. Vui lòng lấy phí lại.",
        );
      return {
        carrier: quote.carrier,
        fee: quote.fee,
        quoteId: quote.id,
        parcel: quote.parcel,
      };
    },
    async dispatch(orderId, body) {
      const intent = await transaction(pool, async (c) => {
        const order = (
          await c.query("SELECT * FROM orders WHERE id=? FOR UPDATE", [orderId])
        ).rows[0];
        if (!order) notFound();
        const paid = (
          await c.query(
            "SELECT 1 FROM payments WHERE order_id=? AND (status='PAID' OR (gateway=? AND status='PENDING' AND ?='MANUAL'))",
            [orderId, codGateway, body.carrier],
          )
        ).rowCount;
        if (!paid || !["CONFIRMED", "PROCESSING"].includes(order.status))
          fail(
            409,
            "ORDER_NOT_PAID",
            "Chỉ tạo vận đơn cho đơn đã thanh toán và đang chuẩn bị giao.",
          );
        const old = (
          await c.query("SELECT * FROM shipments WHERE order_id=?", [orderId])
        ).rows[0];
        if (old) {
          if (old.carrier !== body.carrier)
            fail(409, "CARRIER_CHANGED", "Đơn đã có vận đơn của hãng khác.");
          if (["CREATING", "UNKNOWN", "FAILED"].includes(old.status))
            fail(
              409,
              "SHIPMENT_REQUIRES_REVIEW",
              "Cần đối soát vận đơn trước khi thao tác tiếp.",
            );
          return { existing: old };
        }
        if (
          body.carrier !== "MANUAL" &&
          (body.carrier !== order.shipping_method ||
            !order.shipping_quote.parcel)
        )
          fail(
            409,
            "CARRIER_MISMATCH",
            "Hãng không khớp phí giao đã xác nhận khi đặt hàng.",
          );
        if (body.carrier !== "MANUAL" && !carriers.enabled(body.carrier))
          fail(503, "CARRIER_NOT_CONFIGURED", "Hãng chưa được cấu hình.");
        const shipment = (
          await insertReturning(
            c,
            "shipments",
            "order_id,carrier,tracking_number,status,request_key",
            "?,?,?,?,?",
            [
              orderId,
              body.carrier,
              body.carrier === "MANUAL" ? (body.trackingNumber ?? null) : null,
              body.carrier === "MANUAL" ? "PENDING" : "CREATING",
              order.order_code,
            ],
            "*",
          )
        ).rows[0];
        await c.query("UPDATE orders SET status='PROCESSING' WHERE id=?", [
          orderId,
        ]);
        return { order, shipment };
      });
      if (intent.existing) return intent.existing;
      if (body.carrier === "MANUAL") return intent.shipment;
      let remote;
      try {
        remote = await carriers.create(
          body.carrier,
          intent.order.shipping_address,
          intent.order.shipping_quote.parcel,
          intent.order.order_code,
        );
      } catch (error) {
        await pool.query(
          "UPDATE shipments SET status='UNKNOWN' WHERE id=? AND status='CREATING'",
          [intent.shipment.id],
        );
        throw error;
      }
      // If this persistence fails, CREATING remains as evidence; never create blindly again.
      return transaction(pool, async (c) => {
        await c.query("SELECT id FROM orders WHERE id=? FOR UPDATE", [orderId]);
        const current = (
          await c.query("SELECT * FROM shipments WHERE id=? FOR UPDATE", [
            intent.shipment.id,
          ])
        ).rows[0];
        if (
          current.tracking_number &&
          current.tracking_number !== remote.trackingNumber
        )
          fail(
            409,
            "SHIPMENT_MISMATCH",
            "Mã hãng không khớp dữ liệu đối soát.",
          );
        return (
          await updateReturning(
            c,
            "UPDATE shipments SET tracking_number=?,provider_reference=?,status=CASE WHEN status='CREATING' THEN 'PENDING' ELSE status END WHERE id=?",
            [remote.trackingNumber, remote.trackingNumber, intent.shipment.id],
            "SELECT * FROM shipments WHERE id=?",
            [intent.shipment.id],
          )
        ).rows[0];
      });
    },
    async manualUpdate(orderId, body) {
      return transaction(pool, async (c) => {
        await c.query("SELECT id FROM orders WHERE id=? FOR UPDATE", [orderId]);
        const s = (
          await c.query(
            "SELECT * FROM shipments WHERE order_id=? AND carrier='MANUAL' FOR UPDATE",
            [orderId],
          )
        ).rows[0];
        if (!s) notFound();
        const allowed = {
          PENDING: ["SHIPPED"],
          SHIPPED: ["DELIVERED"],
          DELIVERED: [],
        };
        if (
          body.status !== s.status &&
          !allowed[s.status]?.includes(body.status)
        )
          fail(409, "INVALID_TRANSITION", "Trạng thái giao hàng không hợp lệ.");
        if (body.status === "DELIVERED") {
          const { rows: [payment] } = await c.query(
            "SELECT id FROM payments WHERE order_id=? AND gateway=? AND status='PENDING' FOR UPDATE",
            [orderId, codGateway],
          );
          if (payment) {
            if (!body.codCollected) fail(409, "COD_NOT_COLLECTED", "Xác nhận đã thu tiền cho đơn COD.");
            await c.query("UPDATE payments SET status='PAID',paid_at=NOW(3) WHERE id=?", [payment.id]);
          }
        }
        return applyState(c, s, body.status, "MANUAL");
      });
    },
    async sync(orderId, trackingNumber) {
      const s = (
        await pool.query(
          "SELECT s.*,o.order_code FROM shipments s JOIN orders o ON o.id=s.order_id WHERE s.order_id=?",
          [orderId],
        )
      ).rows[0];
      if (!s) notFound();
      if (s.carrier === "MANUAL")
        fail(409, "MANUAL_SHIPMENT", "Dùng cập nhật vận chuyển thủ công.");
      const ref = trackingNumber ?? s.tracking_number;
      if (!ref)
        fail(
          409,
          "TRACKING_REQUIRED",
          "Cần mã vận đơn từ hãng để đối soát kết quả tạo đơn chưa rõ.",
        );
      const observedAt = new Date();
      const result = await carriers.track(s.carrier, ref, s.order_code);
      return transaction(pool, async (c) => {
        await c.query("SELECT id FROM orders WHERE id=? FOR UPDATE", [orderId]);
        const current = (
          await c.query("SELECT * FROM shipments WHERE id=? FOR UPDATE", [s.id])
        ).rows[0];
        if (current.tracking_number && current.tracking_number !== ref)
          fail(409, "SHIPMENT_MISMATCH", "Mã vận đơn không khớp.");
        await c.query(
          "UPDATE shipments SET tracking_number=?,provider_reference=? WHERE id=?",
          [ref, ref, s.id],
        );
        return applyState(
          c,
          current,
          result.status,
          result.providerStatus,
          observedAt,
        );
      });
    },
    async viettelWebhook(headers, body) {
      if (
        !config.viettelPostEnabled ||
        !config.viettelPostWebhookAuthorization ||
        !equalSecret(
          headers.authorization,
          config.viettelPostWebhookAuthorization,
        )
      )
        fail(401, "INVALID_SIGNATURE", "Webhook không hợp lệ.");
      const b = z
          .object({
            DATA: z
              .object({
                ORDER_NUMBER: text(120),
                ORDER_REFERENCE: z.string().max(120).optional(),
                ORDER_STATUS: z.number().int(),
                ORDER_STATUSDATE: z
                  .string()
                  .regex(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/),
              })
              .passthrough(),
          })
          .passthrough()
          .parse(body),
        d = b.DATA;
      return transaction(pool, async (c) => {
        const lookup = (
          await c.query(
            "SELECT s.*,o.order_code FROM shipments s JOIN orders o ON o.id=s.order_id WHERE s.carrier='VIETTEL_POST' AND (s.tracking_number=? OR s.request_key=?)",
            [d.ORDER_NUMBER, d.ORDER_REFERENCE ?? ""],
          )
        ).rows[0];
        if (!lookup) return;
        await c.query("SELECT id FROM orders WHERE id=? FOR UPDATE", [
          lookup.order_id,
        ]);
        const shipment = (
          await c.query("SELECT * FROM shipments WHERE id=? FOR UPDATE", [
            lookup.id,
          ])
        ).rows[0];
        if (
          (shipment.tracking_number &&
            shipment.tracking_number !== d.ORDER_NUMBER) ||
          (d.ORDER_REFERENCE && d.ORDER_REFERENCE !== lookup.order_code)
        )
          fail(409, "SHIPMENT_MISMATCH", "Vận đơn không khớp.");
        const eventKey = digest(
          JSON.stringify([d.ORDER_NUMBER, d.ORDER_STATUS, d.ORDER_STATUSDATE]),
        );
        const inserted = await insertUniqueReturning(
          c,
          "shipping_events",
          "shipment_id,carrier,event_key,payload",
          "?,'VIETTEL_POST',?,?",
          [shipment.id, eventKey, body],
        );
        if (!inserted.rowCount) return;
        await c.query(
          "UPDATE shipments SET tracking_number=?,provider_reference=? WHERE id=?",
          [d.ORDER_NUMBER, d.ORDER_NUMBER, shipment.id],
        );
        const status =
          d.ORDER_STATUS === 501
            ? "DELIVERED"
            : [101, 107, 201, 502, 503, 504, 505, 506, 515].includes(
                  d.ORDER_STATUS,
                )
              ? "FAILED"
              : [105, 200, 202, 300, 400, 500, 507, 508, 509, 550].includes(
                    d.ORDER_STATUS,
                  )
                ? "SHIPPED"
                : "PENDING";
        const [day, month, year, hour, minute, second] =
          d.ORDER_STATUSDATE.split(/[\/ :]/);
        const observedAt = new Date(
          `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`,
        );
        if (!Number.isFinite(observedAt.getTime()))
          fail(422, "INVALID_EVENT_TIME", "Thời gian vận đơn không hợp lệ.");
        await applyState(
          c,
          shipment,
          status,
          String(d.ORDER_STATUS),
          observedAt,
        );
      });
    },
  };
  return service;
}
export function shippingRoutes(pool, config, carriers, shipping) {
  const r = Router();
  r.get("/shop", (req, res) =>
    ok(res, {
      user: req.user ?? null,
      csrfToken: req.csrfToken ?? null,
      sepayEnabled: config.sepayEnabled,
      manualShippingFee: config.manualShippingFee,
      shippingMethods: ["MANUAL", "GHN", "GHTK", "VIETTEL_POST"].map(
        (code) => ({
          code,
          enabled: code === "MANUAL" || carriers.enabled(code),
        }),
      ),
    }),
  );
  r.get("/shipping/locations/:carrier", requireAuth, async (req, res) => {
    const carrier = z.enum(["GHN", "VIETTEL_POST"]).parse(req.params.carrier),
      q = z
        .object({ provinceId: z.coerce.number().int().positive().optional() })
        .strict()
        .parse(req.query);
    ok(res, await carriers.locations(carrier, q.provinceId));
  });
  r.post("/shipping/quotes", requireAuth, async (req, res) => {
    const b = z
      .object({ addressId: uuid, carrier: externalCarrier })
      .strict()
      .parse(req.body);
    ok(res, await shipping.quote(req.user.id, b.addressId, b.carrier), 201);
  });
  r.post("/admin/orders/:id/shipment", requireAdmin, async (req, res) => {
    const b = z
      .object({ carrier: carrierSchema, trackingNumber: text(120).optional() })
      .strict()
      .parse(req.body);
    ok(res, await shipping.dispatch(uuid.parse(req.params.id), b), 201);
  });
  r.patch("/admin/orders/:id/shipment", requireAdmin, async (req, res) => {
    const b = z
      .object({ status: z.enum(["SHIPPED", "DELIVERED"]), codCollected: z.boolean().optional() })
      .strict()
      .parse(req.body);
    ok(res, await shipping.manualUpdate(uuid.parse(req.params.id), b));
  });
  r.post("/admin/orders/:id/shipment/sync", requireAdmin, async (req, res) => {
    const b = z
      .object({ trackingNumber: text(120).optional() })
      .strict()
      .parse(req.body);
    ok(res, await shipping.sync(uuid.parse(req.params.id), b.trackingNumber));
  });
  return r;
}
