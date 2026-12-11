import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { insertReturning } from "../../src/db.js";
import { setup } from "./helpers.js";

test("legacy registration addresses are copied once without replacing saved shipping addresses", async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const legacy = await ctx.user();
  const existing = await ctx.user();
  for (const user of [legacy, existing]) {
    await insertReturning(ctx.pool, "addresses",
      "user_id,address_type,recipient_name,phone,address_line,ward,province,country_code",
      "?,'BILLING','Nguyễn An','0901234567','12 Lê Lợi','Phường A','Hà Nội','VN'",
      [user.id], "id");
  }
  const saved = await ctx.request("/addresses", "POST", {
    recipientName: "Người nhận khác", phone: "0901234567", addressLine: "Địa chỉ đã lưu", ward: "Phường B", province: "Hà Nội",
  }, existing);
  assert.equal(saved.status, 201);
  const sql = await readFile(new URL("../../db/migrations/008_registration_shipping_address.sql", import.meta.url), "utf8");
  await ctx.pool.query(sql);
  await ctx.pool.query(sql);
  const addresses = (await ctx.request("/addresses", "GET", undefined, legacy)).body.data;
  const shipping = addresses.filter((address) => address.addressType === "SHIPPING");
  assert.equal(shipping.length, 1);
  assert.equal(shipping[0].addressLine, "12 Lê Lợi");
  assert.equal(shipping[0].isDefault, true);
  const preserved = (await ctx.request("/addresses", "GET", undefined, existing)).body.data.filter((address) => address.addressType === "SHIPPING");
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].id, saved.body.data.id);
  assert.equal(preserved[0].addressLine, "Địa chỉ đã lưu");
});
