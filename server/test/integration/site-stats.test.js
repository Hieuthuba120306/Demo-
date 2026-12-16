// Integration test cho GET /api/v1/stats/about (server/src/site-stats.js):
// các con số ở trang Giới thiệu phải thay đổi theo database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";
let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const stats = async () => {
  const response = await ctx.request("/stats/about");
  assert.equal(response.status, 200);
  return response.body.data;
};

test("about stats match the catalogue and follow database changes", async () => {
  const before = await stats();
  // Số sản phẩm bằng tổng của trang Sản phẩm; seed gắn 6 mô hình 3D.
  const listed = await ctx.request("/products?pageSize=1");
  assert.equal(before.products, listed.body.meta.total);
  assert.ok(before.categories >= 1);
  assert.ok(before.models >= 6);
  assert.deepEqual(Object.keys(before).sort(), ["categories", "customers", "models", "products"]);

  // Ẩn một sản phẩm có mô hình 3D: giảm cả số sản phẩm và số mô hình.
  await ctx.pool.query("UPDATE products SET is_active=false WHERE slug='marble-run'");
  try {
    const hidden = await stats();
    assert.equal(hidden.products, before.products - 1);
    assert.equal(hidden.models, before.models - 1);
  } finally {
    await ctx.pool.query("UPDATE products SET is_active=true WHERE slug='marble-run'");
  }

  // Khách mới được tính; Admin không được tính; khách bị khóa không được tính.
  const customer = await ctx.user();
  await ctx.user("ADMIN");
  assert.equal((await stats()).customers, before.customers + 1);
  await ctx.pool.query("UPDATE users SET is_active=false WHERE id=?", [customer.id]);
  assert.equal((await stats()).customers, before.customers);
});
