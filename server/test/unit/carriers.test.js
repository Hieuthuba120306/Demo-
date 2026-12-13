import { test } from "node:test";
import assert from "node:assert/strict";
import { createCarriers } from "../../src/carriers.js";
const config = {
  carrierEnvironment: "sandbox",
  ghnEnabled: true,
  ghnToken: "ghn-secret",
  ghnShopId: "10",
  senderName: "Shop",
  senderPhone: "0901234567",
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
  },
};
test("GHN uses its official sandbox endpoint and never collects COD on prepaid orders", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url: String(url), options, body });
    return Response.json({
      code: 200,
      data: String(url).includes("/fee")
        ? { total: 25000 }
        : { order_code: "GHN123", total_fee: 25000 },
    });
  };
  const carriers = createCarriers(config, fetcher);
  assert.equal((await carriers.quote("GHN", address, parcel)).fee, 25000);
  assert.equal(
    (await carriers.create("GHN", address, parcel, "DH123")).trackingNumber,
    "GHN123",
  );
  const create = calls.find((c) => c.url.includes("/shipping-order/create"));
  assert.ok(create.url.startsWith("https://dev-online-gateway.ghn.vn/"));
  assert.equal(create.body.cod_amount, 0);
  assert.equal(create.options.headers.Token, "ghn-secret");
  assert.equal(create.options.headers.ShopId, "10");
  assert.ok(calls.every((c) => c.options.redirect === "error"));
});
test("carriers other than GHN are refused without any network call", async () => {
  const carriers = createCarriers(config, () => {
    throw Error("must not fetch");
  });
  for (const carrier of ["GHTK", "VIETTEL_POST"]) {
    assert.equal(carriers.enabled(carrier), false);
    await assert.rejects(carriers.quote(carrier, address, parcel), {
      code: "CARRIER_UNSUPPORTED",
    });
  }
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
