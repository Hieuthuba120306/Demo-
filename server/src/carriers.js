import { z } from "zod";
import { fail } from "./http.js";
// Official API contracts and fixed egress hosts: docs/shipping.md.
const feeSchema = z.number().int().min(0).max(10000000);
const referenceSchema = z.string().min(1).max(120);
export function createCarriers(config, fetcher = fetch) {
  const live = config.carrierEnvironment === "production";
  const hosts = {
    GHN: live
      ? "https://online-gateway.ghn.vn"
      : "https://dev-online-gateway.ghn.vn",
    GHTK: live
      ? "https://services.giaohangtietkiem.vn"
      : "https://services-staging.ghtklab.com",
    VIETTEL_POST: live
      ? "https://partner.viettelpost.vn"
      : "https://partnerdev.viettelpost.vn",
  };
  const enabled = (carrier) =>
    ({
      GHN: config.ghnEnabled,
      GHTK: config.ghtkEnabled,
      VIETTEL_POST: config.viettelPostEnabled,
    })[carrier] ?? false;
  function check(carrier) {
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
      Token: {
        GHN: config.ghnToken,
        GHTK: config.ghtkToken,
        VIETTEL_POST: config.viettelPostToken,
      }[carrier],
    };
    if (carrier === "GHN") headers.ShopId = config.ghnShopId;
    if (carrier === "GHTK") headers["X-Client-Source"] = config.ghtkPartnerCode;
    let response, payload;
    try {
      response = await fetcher(hosts[carrier] + route, {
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
        "Không kết nối được hãng vận chuyển. Vui lòng thử lại hoặc chọn giao thủ công.",
      );
    }
    if (
      !response.ok ||
      !(carrier === "GHN"
        ? payload.code === 200
        : carrier === "GHTK"
          ? payload.success === true
          : payload.status === 200 && payload.error === false)
    )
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
  const vtpBody = (address, parcel) => ({
    PRODUCT_WEIGHT: parcel.weight,
    PRODUCT_PRICE: parcel.value,
    MONEY_COLLECTION: 0,
    NATIONAL_TYPE: 1,
    PRODUCT_LENGTH: parcel.length,
    PRODUCT_WIDTH: parcel.width,
    PRODUCT_HEIGHT: parcel.height,
    PRODUCT_TYPE: "HH",
    ORDER_SERVICE: config.viettelPostService,
    ORDER_SERVICE_ADD: "",
    SENDER_PROVINCE: config.senderProvinceId,
    SENDER_DISTRICT: null,
    SENDER_WARD: config.senderWardId,
    RECEIVER_PROVINCE: z
      .number()
      .int()
      .positive()
      .parse(address.carrier_codes.vtpProvinceId),
    RECEIVER_DISTRICT: null,
    RECEIVER_WARD: z
      .number()
      .int()
      .positive()
      .parse(address.carrier_codes.vtpWardId),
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
      if (carrier === "VIETTEL_POST") {
        raw = (
          await request(
            carrier,
            provinceId
              ? `/v3/categories/listWardsNew?provinceId=${provinceId}`
              : "/v3/categories/listProvinceNew",
            "GET",
          )
        ).data;
        return parse(
          z.array(z.record(z.string(), z.unknown())).max(1000),
          raw,
        ).map((r) => ({
          id: parse(z.number().int(), provinceId ? r.WARDS_ID : r.PROVINCE_ID),
          name: parse(z.string(), provinceId ? r.WARDS_NAME : r.PROVINCE_NAME),
        }));
      }
      fail(422, "LOCATION_NOT_SUPPORTED", "Hãng này sử dụng địa chỉ dạng chữ.");
    },
    async quote(carrier, address, parcel) {
      check(carrier);
      let fee;
      if (carrier === "GHN")
        fee = parse(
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
      else if (carrier === "GHTK") {
        const query = new URLSearchParams({
          pick_province: config.senderProvince,
          pick_ward: config.senderWard,
          pick_address: config.senderAddress,
          province: address.province,
          ward: address.ward,
          address: address.address_line,
          weight: String(parcel.weight),
          value: String(parcel.value),
          transport: "road",
        });
        const f = (
          await request(carrier, "/services/shipment/fee?" + query, "GET")
        ).fee;
        const parsed = parse(
          z.object({
            fee: feeSchema,
            insurance_fee: feeSchema.default(0),
            delivery: z.boolean(),
            extFees: z.array(z.object({ amount: feeSchema })).default([]),
          }),
          f,
        );
        if (!parsed.delivery)
          fail(409, "UNSERVICEABLE_ADDRESS", "Hãng chưa giao đến địa chỉ này.");
        fee = parse(
          feeSchema,
          parsed.fee +
            parsed.insurance_fee +
            parsed.extFees.reduce((sum, f) => sum + f.amount, 0),
        );
      } else
        fee = parse(
          feeSchema,
          (
            await request(
              carrier,
              "/v2/order/getPrice",
              "POST",
              vtpBody(address, parcel),
            )
          ).data?.MONEY_TOTAL,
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
      } else if (carrier === "GHTK") {
        const body = {
          products: parcel.items.map((i) => ({
            name: i.name,
            weight: i.weight / 1000,
            quantity: i.quantity,
            price: i.price,
          })),
          order: {
            id: orderCode,
            pick_name: config.senderName,
            pick_tel: config.senderPhone,
            pick_address: config.senderAddress,
            pick_province: config.senderProvince,
            pick_ward: config.senderWard,
            name: address.recipient_name,
            tel: address.phone,
            address: address.address_line,
            province: address.province,
            ward: address.ward,
            hamlet: "Khác",
            is_freeship: 1,
            pick_money: 0,
            value: parcel.value,
            transport: "road",
            pick_option: "cod",
          },
        };
        trackingNumber = parse(
          referenceSchema,
          (await request(carrier, "/services/shipment/order", "POST", body))
            .order?.label,
        );
      } else {
        const body = {
          ...vtpBody(address, parcel),
          ORDER_NUMBER: orderCode,
          CHECK_UNIQUE: true,
          ORDER_TYPE: 1,
          TYPE: 1,
          ORDER_PAYMENT: 1,
          PRODUCT_NAME: parcel.items
            .map((i) => i.name)
            .join(", ")
            .slice(0, 200),
          PRODUCT_QUANTITY: parcel.items.reduce((n, i) => n + i.quantity, 0),
          SENDER_FULLNAME: config.senderName,
          SENDER_PHONE: config.senderPhone,
          SENDER_ADDRESS: [
            config.senderAddress,
            config.senderWard,
            config.senderProvince,
          ].join(", "),
          RECEIVER_FULLNAME: address.recipient_name,
          RECEIVER_PHONE: address.phone,
          RECEIVER_ADDRESS: fullAddress(address),
          LIST_ITEM: parcel.items.map((i) => ({
            PRODUCT_NAME: i.name,
            PRODUCT_PRICE: i.price,
            PRODUCT_QUANTITY: i.quantity,
            PRODUCT_WEIGHT: i.weight,
          })),
        };
        trackingNumber = parse(
          referenceSchema,
          (await request(carrier, "/v2/order/createOrder", "POST", body)).data
            ?.ORDER_NUMBER,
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
      if (carrier === "GHTK") {
        const data = (
          await request(
            carrier,
            "/services/shipment/v2/" + encodeURIComponent(trackingNumber),
            "GET",
          )
        ).order;
        const p = parse(
          z.object({
            label_id: referenceSchema,
            partner_id: z.string(),
            status: z.union([z.string(), z.number()]),
          }),
          data,
        );
        if (p.label_id !== trackingNumber || p.partner_id !== orderCode)
          fail(502, "SHIPMENT_MISMATCH", "Vận đơn không khớp.");
        const status = Number(p.status);
        return {
          providerStatus: String(status),
          status: [5, 6].includes(status)
            ? "DELIVERED"
            : [3, 4].includes(status)
              ? "SHIPPED"
              : [-1, 9, 10, 11].includes(status)
                ? "FAILED"
                : "PENDING",
        };
      }
      fail(
        409,
        "USES_WEBHOOK",
        "Viettel Post cập nhật qua webhook đã cấu hình.",
      );
    },
  };
}
