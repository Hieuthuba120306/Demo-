import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";
import { insertReturning } from "../../src/db.js";
import { importCatalogueReviews } from "../../scripts/import-catalogue-reviews.js";

test("catalogue review imports are idempotent, keep provenance and preserve customer data", async (t) => {
  const ctx = await setup();
  const product = (await ctx.request("/products/marble-run")).body.data;
  const buyer = await ctx.user();
  const review = (await insertReturning(ctx.pool, "reviews", "user_id,product_id,rating,title,comment", "?,?,5,'Khách hàng','Đánh giá khách hàng'", [buyer.id, product.id])).rows[0];
  t.after(async () => {
    await ctx.pool.query("DELETE FROM catalogue_reviews WHERE product_id=?", [product.id]);
    await ctx.pool.query("DELETE FROM reviews WHERE id=?", [review.id]);
    await ctx.close();
  });
  const source = [{ id: "marble-run", reviews: [
    { author: "Nội dung cửa hàng", rating: 4, title: "Nhận xét 1", comment: "Nội dung 1", date: "Hôm qua", verified: true },
    { author: "Nội dung cửa hàng 2", rating: 4, title: "Nhận xét 2", comment: "Nội dung 2", date: "Tuần trước", verified: true },
  ] }];
  assert.equal((await importCatalogueReviews(ctx.pool, source)).inserted, 2);
  assert.equal((await importCatalogueReviews(ctx.pool, source)).inserted, 0);
  const updated = (await ctx.request("/products/marble-run")).body.data;
  assert.equal(updated.reviewCount, 3);
  assert.equal(updated.rating, 4.3);
  assert.equal(updated.stock, product.stock);
  assert.equal(updated.price, product.price);
  const feedback = (await ctx.request("/products/marble-run/reviews")).body;
  assert.equal(feedback.meta.total, 3);
  assert.equal(feedback.data.filter(row => row.source === "CATALOGUE").length, 2);
  assert.ok(feedback.data.filter(row => row.source === "CATALOGUE").every(row => !row.verified && row.userId === null));
  assert.equal(feedback.data.find(row => row.id === review.id).source, "CUSTOMER");
  assert.equal((await ctx.pool.query("SELECT comment FROM reviews WHERE id=?", [review.id])).rows[0].comment, "Đánh giá khách hàng");
});
