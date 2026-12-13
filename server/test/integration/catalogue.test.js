import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";
let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());
test("PATCH only updates supplied fields and never reapplies creation defaults", async () => {
  const admin = await ctx.user("ADMIN");
  const category = (await ctx.request("/categories")).body.data[0];
  const p = (
    await ctx.request(
      "/admin/products",
      "POST",
      {
        slug: "patch-" + Date.now(),
        name: "Đồ chơi",
        summary: "Giữ mô tả",
        details: { age: "6–8 tuổi" },
        isActive: false,
        price: 100000,
        stock: 5,
        categoryId: category.id,
        weight: 500,
        length: 20,
        width: 15,
        height: 8,
      },
      admin,
    )
  ).body.data;
  const changed = await ctx.request(
    "/admin/products/" + p.id,
    "PATCH",
    { price: 120000 },
    admin,
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.summary, "Giữ mô tả");
  assert.equal(changed.body.data.isActive, false);
  assert.equal(changed.body.data.details.age, "6–8 tuổi");
  assert.equal(
    (await ctx.request("/admin/products/" + p.id, "GET", undefined, admin))
      .status,
    200,
  );
  assert.equal(
    (await ctx.request("/admin/products", "GET", undefined, admin)).status,
    200,
  );
  assert.equal(
    (await ctx.request("/admin/products/" + p.id, "PATCH", {}, admin)).status,
    422,
  );
  await ctx.pool.query("DELETE FROM products WHERE id=?", [p.id]);
});
test("catalogue reads from DB; Admin CRUD and reviews enforce permissions", async () => {
  const { request, user, pool } = ctx;
  const customer = await user(),
    admin = await user("ADMIN");
  const list = await request("/products?pageSize=2&sort=price-asc");
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 2);
  assert.ok(list.body.meta.total >= 60);
  assert.ok(list.body.data[0].price <= list.body.data[1].price);
  assert.equal((await request("/products?sort=price;DROP")).status, 422);
  const product = (await request("/products/marble-run")).body.data;
  assert.equal(product.slug, "marble-run");
  assert.equal(product.reviewCount, 0);
  assert.equal(
    (await request("/admin/products", "POST", {}, customer)).status,
    403,
  );
  const category = (await request("/categories")).body.data[0];
  const created = await request(
    "/admin/products",
    "POST",
    {
      slug: "test-" + Date.now(),
      name: "Đồ chơi thử",
      categoryId: category.id,
      price: 150000,
      stock: 5,
      weight: 500,
      length: 20,
      width: 15,
      height: 8,
    },
    admin,
  );
  assert.equal(created.status, 201);
  const edit = await request(
    "/admin/products/" + created.body.data.id,
    "PATCH",
    { price: 180000 },
    admin,
  );
  assert.equal(edit.status, 200);
  assert.equal(edit.body.data.price, 180000);
  assert.equal(
    (
      await request(
        "/products/marble-run/reviews",
        "POST",
        { rating: 5, title: "Hay", comment: "Rất phù hợp" },
        customer,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/admin/products/" + created.body.data.id,
        "PATCH",
        { stock: -1 },
        admin,
      )
    ).status,
    422,
  );
  const inactive = await request(
    "/admin/products/" + created.body.data.id,
    "PATCH",
    { isActive: false },
    admin,
  );
  assert.equal(inactive.status, 200);
  assert.equal(
    (await request("/products/" + created.body.data.slug)).status,
    404,
  );
  await pool.query("DELETE FROM products WHERE id=?", [created.body.data.id]);
});

test("products cannot be created or left without packed shipping measurements", async () => {
  const admin = await ctx.user("ADMIN");
  const category = (await ctx.request("/categories")).body.data[0];
  const base = { slug: "measure-" + Date.now(), name: "Đồ chơi đo đạc", categoryId: category.id, price: 120000, stock: 2 };
  assert.equal((await ctx.request("/admin/products", "POST", base, admin)).status, 422);
  const created = await ctx.request("/admin/products", "POST", { ...base, weight: 400, length: 20, width: 15, height: 6 }, admin);
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  assert.equal((await ctx.request("/admin/products/" + id, "PATCH", { weight: null }, admin)).status, 422);
  assert.equal((await ctx.request("/admin/products/" + id, "PATCH", { height: 0 }, admin)).status, 422);
  const kept = (await ctx.request("/admin/products/" + id, "GET", undefined, admin)).body.data;
  assert.deepEqual([kept.weight, kept.length, kept.width, kept.height], [400, 20, 15, 6]);
  await ctx.pool.query("DELETE FROM products WHERE id=?", [id]);
});
