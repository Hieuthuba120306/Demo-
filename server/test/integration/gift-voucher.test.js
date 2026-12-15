import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setup } from "./helpers.js";

test("gift draws persist one shared voucher across concurrent retries and can be applied at checkout", async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const playId = randomBytes(16).toString("hex");
  const results = await Promise.all([0, 1, 2].map(box => ctx.request("/christmas-draw", "POST", { playId, box })));
  results.forEach(result => assert.equal(result.status, 200));
  const gift = results[0].body.data;
  assert.ok([10, 20, 30].includes(gift.percent));
  assert.match(gift.code, /^XMAS-HOP-(DO|XANH|BIEN)$/);
  assert.ok(results.every(result => result.body.data.code === gift.code && result.body.data.percent === gift.percent));
  const vouchers = (await ctx.pool.query("SELECT * FROM vouchers WHERE code=?", [gift.code])).rows;
  assert.equal(vouchers.length, 1);
  assert.equal(vouchers[0].discount_value, gift.percent);
  // Holiday vouchers are shared: unlimited total uses, one use per customer.
  assert.equal(vouchers[0].usage_limit, null);
  assert.equal(vouchers[0].per_user_limit, 1);
  assert.ok(vouchers[0].ends_at > new Date());
  const buyer = await ctx.user();
  const product = (await ctx.request("/products/marble-run")).body.data;
  assert.equal((await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, buyer)).status, 200);
  const preview = await ctx.request("/vouchers/preview", "POST", { code: gift.code }, buyer);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.data.discount, Math.floor(product.price * gift.percent / 100));
});
