import { test } from "node:test";
import assert from "node:assert/strict";
import { createCarriers } from "../../src/carriers.js";
const config = {
  carrierEnvironment: "sandbox",
  ghnEnabled: true,
  ghnToken: "ghn-secret",
  ghnShopId: "10",
  ghtkEnabled: true,
  ghtkToken: "ghtk-secret",
  ghtkPartnerCode: "S10",
  viettelPostEnabled: true,
  viettelPostToken: "vtp-secret",
  viettelPostService: "VHT",
  senderName: "Shop",
  senderPhone: "0901234567",
  senderAddress: "12 A",
  senderProvince: "Hà Nội",
  senderWard: "Phường A",
  senderProvinceId: 1,
  senderWardId: 10,
};
const parcel = {
  weight: 1000,
  length: 20,
  width: 15,
  height: 10,
  value: 100000,
  items: [
    {
      name: "Đồ chơi",
      quantity: 2,
      price: 50000,
      weight: 500,
      length: 20,
      width: 15,
      height: 5,
    },
  ],
};
const address = {
  recipient_name: "Khách",
  phone: "0901234567",
  address_line: "12 B",
  province: "Hà Nội",
  ward: "Phường B",
  carrier_codes: {
    ghnProvinceId: 1000001,
    ghnWardId: 1000010,
    vtpProvinceId: 1,
    vtpWardId: 10,
  },
};
test("three carriers use official sandbox endpoints and never collect COD on prepaid orders", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url: String(url), options, body });
    if (String(url).includes("ghn.vn"))
      return Response.json({
        code: 200,
        data: String(url).includes("/fee")
          ? { total: 25000 }
          : { order_code: "GHN123", total_fee: 25000 },
      });
    if (String(url).includes("ghtklab"))
      return Response.json({
        success: true,
        ...(String(url).includes("/fee")
          ? { fee: { fee: 20000, insurance_fee: 5000, delivery: true } }
          : { order: { label: "GHTK123" } }),
      });
    return Response.json({
      status: 200,
      error: false,
      data: String(url).includes("getPrice")
        ? { MONEY_TOTAL: 25000 }
        : { ORDER_NUMBER: "VTP123" },
    });
  };
  const carriers = createCarriers(config, fetcher);
  for (const carrier of ["GHN", "GHTK", "VIETTEL_POST"]) {
    assert.equal((await carriers.quote(carrier, address, parcel)).fee, 25000);
    assert.ok(
      (await carriers.create(carrier, address, parcel, "DH123")).trackingNumber,
    );
  }
  assert.equal(
    calls.find((c) => c.url.includes("/shipping-order/create")).body.cod_amount,
    0,
  );
  assert.equal(
    calls.find((c) => c.url.includes("/shipment/order")).body.order.pick_money,
    0,
  );
  assert.equal(
    calls.find((c) => c.url.includes("/shipment/order")).body.order.is_freeship,
    1,
  );
  assert.equal(
    calls.find((c) => c.url.includes("/createOrder")).body.ORDER_PAYMENT,
    1,
  );
  assert.equal(
    calls.find((c) => c.url.includes("/createOrder")).body.MONEY_COLLECTION,
    0,
  );
  assert.equal(
    calls.find((c) => c.url.includes("/shipment/order")).body.products[0]
      .weight,
    0.5,
  );
  assert.ok(calls.every((c) => c.options.redirect === "error"));
});
test("disabled carrier, malformed prices and provider timeouts fail explicitly", async () => {
  const disabled = createCarriers({ ...config, ghnEnabled: false }, () => {
    throw Error("must not fetch");
  });
  await assert.rejects(disabled.quote("GHN", address, parcel), {
    code: "CARRIER_NOT_CONFIGURED",
  });
  const bad = createCarriers(config, async () =>
    Response.json({ code: 200, data: { total: -1 } }),
  );
  await assert.rejects(bad.quote("GHN", address, parcel), {
    code: "INVALID_PROVIDER_RESPONSE",
  });
  const timeout = createCarriers(config, async () => {
    throw new Error("timeout");
  });
  await assert.rejects(timeout.create("GHN", address, parcel, "DH123"), {
    code: "CARRIER_UNAVAILABLE",
  });
});
