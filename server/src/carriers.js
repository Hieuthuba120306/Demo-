import { z } from "zod";
import { fail } from "./http.js";
// GHN (Giao Hàng Nhanh) is the only carrier. Official API contract and fixed egress hosts: docs/shipping.md.
const feeSchema = z.number().int().min(0).max(10000000);
const referenceSchema = z.string().min(1).max(120);
export function createCarriers(config, fetcher = fetch) {
  const live = config.carrierEnvironment === "production";
  const host = live
    ? "https://online-gateway.ghn.vn"
    : "https://dev-online-gateway.ghn.vn";
  const enabled = (carrier) => carrier === "GHN" && Boolean(config.ghnEnabled);
  function check(carrier) {
    if (carrier !== "GHN")
      fail(422, "CARRIER_UNSUPPORTED", "Cửa hàng hiện chỉ giao hàng qua GHN.");
    if (!enabled(carrier))
      fail(
        503,
        "CARRIER_NOT_CONFIGURED",
        "Hãng vận chuyển chưa được cấu hình.",
      );
  }
  async function request(carrier, route, method = "POST", body) {
    check(carrier);
    const headers = {
      "Content-Type": "application/json",
      Token: config.ghnToken,
      ShopId: config.ghnShopId,
    };
    let response, payload;
    try {
      response = await fetcher(host + route, {
        method,
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      let bytes = 0;
      const chunks = [];
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > 1048576) throw Error("Large provider response");
        chunks.push(chunk);
      }
      payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      fail(
        502,
        "CARRIER_UNAVAILABLE",
        "Không kết nối được hãng vận chuyển. Vui lòng thử lại sau.",
      );
    }
    if (!response.ok || payload.code !== 200)
      fail(
        502,
        "CARRIER_REJECTED",
        "Hãng vận chuyển từ chối yêu cầu. Kiểm tra cấu hình, địa chỉ và kiện hàng.",
      );
    return payload;
  }
  function parse(schema, value) {
    const result = schema.safeParse(value);
    if (!result.success)
      fail(
        502,
        "INVALID_PROVIDER_RESPONSE",
        "Dữ liệu hãng vận chuyển không hợp lệ.",
      );
    return result.data;
  }
  const fullAddress = (a) => [a.address_line, a.ward, a.province].join(", ");
  const ghnBody = (address, parcel) => ({
    weight: parcel.weight,
    length: parcel.length,
    width: parcel.width,
    height: parcel.height,
    service_type_id: parcel.weight < 20000 ? 2 : 5,
    insurance_value: Math.min(parcel.value, 5000000),
    is_new_to_address: true,
    to_ward_id_v2: z
      .number()
      .int()
      .positive()
      .parse(address.carrier_codes.ghnWardId),
    to_address_v2: fullAddress(address),
    items: parcel.items.map((i) => ({
      name: i.name,
      code: i.slug,
      quantity: i.quantity,
      price: i.price,
      weight: i.weight,
      length: i.length,
      width: i.width,
      height: i.height,
    })),
  });
  return {
    enabled,
    async locations(carrier, provinceId) {
      let raw;
      if (carrier === "GHN") {
        const route = provinceId
          ? `/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${provinceId}&limit=200`
          : "/shiip/public-api/v3/master-data/province/all?limit=200";
        raw = (await request(carrier, route, "GET")).data;
        const rows = parse(
          z
            .array(
              z.object({
                _id: z.number().int(),
                name: z.string(),
                status: z.number().optional(),
              }),
            )
            .max(500),
          raw,
        );
        return rows
          .filter((r) => !r.status || r.status === 1)
          .map((r) => ({ id: r._id, name: r.name }));
      }
      fail(422, "CARRIER_UNSUPPORTED", "Cửa hàng hiện chỉ giao hàng qua GHN.");
    },
    async quote(carrier, address, parcel) {
      check(carrier);
      const fee = parse(
        feeSchema,
        (
          await request(
            carrier,
            "/shiip/public-api/v2/shipping-order/fee",
            "POST",
            ghnBody(address, parcel),
          )
        ).data?.total,
      );
      return { carrier, fee };
    },
    async create(carrier, address, parcel, orderCode, codAmount = 0) {
      check(carrier);
      let trackingNumber;
      if (carrier === "GHN") {
        const body = {
          ...ghnBody(address, parcel),
          client_order_code: orderCode,
          to_name: address.recipient_name,
          to_phone: address.phone,
          to_address: fullAddress(address),
          to_ward_name: address.ward,
          to_province_name: address.province,
          from_name: config.senderName,
          from_phone: config.senderPhone,
          // Pickup address comes from ShopId, matching the quote's pickup route.
          cod_amount: codAmount,
          payment_type_id: 1,
          required_note: "CHOXEMHANGKHONGTHU",
        };
        trackingNumber = parse(
          referenceSchema,
          (
            await request(
              carrier,
              "/shiip/public-api/v2/shipping-order/create",
              "POST",
              body,
            )
          ).data?.order_code,
        );
      }
      return { trackingNumber, status: "PENDING" };
    },
    async track(carrier, trackingNumber, orderCode) {
      check(carrier);
      if (carrier === "GHN") {
        const data = (
          await request(
            carrier,
            "/shiip/public-api/v2/shipping-order/detail?order_code=" +
              encodeURIComponent(trackingNumber),
            "GET",
          )
        ).data;
        const p = parse(
          z.object({
            order_code: referenceSchema,
            client_order_code: z.string(),
            status: z.string().max(80),
          }),
          data,
        );
        if (
          p.order_code !== trackingNumber ||
          p.client_order_code !== orderCode
        )
          fail(502, "SHIPMENT_MISMATCH", "Vận đơn không khớp.");
        return {
          providerStatus: p.status,
          status:
            p.status === "delivered"
              ? "DELIVERED"
              : [
                    "picked",
                    "storing",
                    "transporting",
                    "sorting",
                    "delivering",
                  ].includes(p.status)
                ? "SHIPPED"
                : ["cancel", "return", "returned", "delivery_fail"].includes(
                      p.status,
                    )
                  ? "FAILED"
                  : "PENDING",
        };
      }
      fail(422, "CARRIER_UNSUPPORTED", "Cửa hàng hiện chỉ giao hàng qua GHN.");
    },
  };
}
